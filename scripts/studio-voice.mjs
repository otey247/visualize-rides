#!/usr/bin/env node
// Offline narrator for ride explainers.
//
//   node scripts/studio-voice.mjs dist/<slug>.html [--out examples/<slug>/voice.json]
//                                 [--voice af_heart] [--speed 0.95] [--dry-run]
//
// Reads the storyboard out of a built page, turns each step's narration into natural spoken text
// ("86 km/h" → "86 kilometres per hour", "3.1 g" → "3.1 gee"), synthesizes it with Kokoro and
// writes voice.json next to the example. The next build embeds the clips; without them the page
// falls back to the browser's own speech synthesis, so this step is optional.
//
// Kokoro is not a dependency of this repo. Install it when you want recorded narration:
//   npm install --no-save kokoro-js
// `--dry-run` needs nothing: it prints the spoken text and the estimated timing for every step.
//
// voice.json: { voice, variants: { [name]: [{ duration, type, audio (base64), text }] } }
// Format and synthesis flow follow the Studio narrator of Visualize (MIT, © 2026 Aaryan).

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { fillLive, hasLive, liveKeys, liveSignature } from "../src/studio/live-text.mjs";
import { parseStudioConfigFromHtml } from "./check-studio.mjs";
import { reviewPaths } from "./studio-review.mjs";

const NUM = String.raw`(\d+(?:[.,]\d+)?)`;
const plural = (n, one, many) => (Number(String(n).replace(",", ".")) === 1 ? one : many);

/** The caption text exactly as it should appear on screen. */
export function normalizeDisplayText(raw) {
  return String(raw ?? "")
    .replace(/\[([^\]|]+)\|[^\]]+\]/g, "$1") // [shown|spoken] → shown
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Turn ride notation into words a voice reads naturally. The caption keeps the crisp original.
 * A narration can force a reading with `[shown|spoken]`, e.g. `[LSM|L S M]`.
 */
export function normalizeSpokenText(raw) {
  let out = String(raw ?? "").replace(/\[([^\]|]+)\|([^\]]+)\]/g, "$2");

  out = out
    // signs and symbols
    .replace(/[−–](?=\s?\d)/g, "minus ")
    .replace(/≈\s*/g, "about ")
    .replace(/≥\s*/g, "at least ")
    .replace(/≤\s*/g, "at most ")
    .replace(/\s*→\s*/g, " to ")
    .replace(/\s*×\s*/g, " times ")
    .replace(/\bv²/g, "v squared")
    .replace(/²/g, " squared")
    // compound units first
    .replace(new RegExp(`${NUM}\\s*km/h\\b`, "g"), (_, n) => `${n} ${plural(n, "kilometre", "kilometres")} per hour`)
    .replace(/\bkm\/h\b/g, "kilometres per hour")
    .replace(new RegExp(`${NUM}\\s*m/s(?:²|\\^2| squared)`, "g"), "$1 metres per second squared")
    .replace(new RegExp(`${NUM}\\s*m/s\\b`, "g"), (_, n) => `${n} ${plural(n, "metre", "metres")} per second`)
    .replace(/\bm\/s\b/g, "metres per second")
    .replace(new RegExp(`${NUM}\\s*rpm\\b`, "gi"), (_, n) => `${n} ${plural(n, "turn", "turns")} per minute`)
    .replace(/\brpm\b/gi, "turns per minute")
    // simple units after a number
    .replace(new RegExp(`${NUM}\\s*kN\\b`, "g"), "$1 kilonewtons")
    .replace(new RegExp(`${NUM}\\s*kW\\b`, "g"), "$1 kilowatts")
    .replace(new RegExp(`${NUM}\\s*MW\\b`, "g"), "$1 megawatts")
    .replace(new RegExp(`${NUM}\\s*kg\\b`, "g"), "$1 kilograms")
    .replace(new RegExp(`${NUM}\\s*km\\b`, "g"), (_, n) => `${n} ${plural(n, "kilometre", "kilometres")}`)
    .replace(new RegExp(`${NUM}\\s*cm\\b`, "g"), "$1 centimetres")
    .replace(new RegExp(`${NUM}\\s*mm\\b`, "g"), "$1 millimetres")
    .replace(new RegExp(`${NUM}\\s*m\\b(?= (?:drop|hill|tower|loop|lift|climb|fall|radius|arm|chain|brake|swing)\\b)`, "g"), "$1 metre")
    .replace(new RegExp(`${NUM}\\s*m\\b(?!/)`, "g"), (_, n) => `${n} ${plural(n, "metre", "metres")}`)
    .replace(new RegExp(`${NUM}\\s*s\\b`, "g"), (_, n) => `${n} ${plural(n, "second", "seconds")}`)
    .replace(new RegExp(`${NUM}\\s*°`, "g"), (_, n) => `${n} ${plural(n, "degree", "degrees")}`)
    .replace(new RegExp(`${NUM}\\s*%`, "g"), "$1 percent")
    // g is always spoken "gee" on a ride page, never "grams"
    .replace(new RegExp(`${NUM}\\s*g\\b`, "g"), "$1 gee")
    .replace(/\b(zero|one|two|three|four|five|six|half a|negative|positive|lateral|vertical)[ -]g\b/gi, "$1 gee")
    .replace(/\bg[- ]forces?\b/gi, (m) => (m.toLowerCase().endsWith("s") ? "gee forces" : "gee force"))
    .replace(/\bg's\b/g, "gees")
    // decimals read better with "point" than with a comma pause
    .replace(/(\d),(\d)/g, "$1.$2");

  return out.replace(/\s+/g, " ").trim();
}

/** Seconds a caption needs when no clip exists — the same rule the page itself uses. */
export function estimateSeconds(text) {
  const words = String(text ?? "").trim().split(/\s+/).filter(Boolean).length;
  return Math.max(4, Math.min(30, 1.2 + words / 2.6));
}

/**
 * `{ variantName: [narration, …] }` for every preset of a STUDIO_CONFIG.
 * Narration may quote live numbers ({topSpeedKmh}); pass the ride's `simModel` and they are filled
 * in for each preset at that step's own settings, exactly as the page shows them on arrival.
 */
export function narrationByVariant(config, simModel = null) {
  if (!config || !Array.isArray(config.steps)) throw new Error("no steps in the page's STUDIO_CONFIG");
  const variants = Array.isArray(config.variants) && config.variants.length ? config.variants : [{ name: "default", defaults: {} }];
  const out = {};
  for (const variant of variants) {
    const name = String(variant.name);
    out[name] = config.steps.map((step, k) => {
      const text = String(step?.narration ?? "");
      if (!hasLive(text)) return text;
      if (typeof simModel !== "function") {
        throw new Error(`step ${k} quotes live numbers (${liveKeys(text).map((key) => `{${key}}`).join(", ")}) but no model was found to fill them`);
      }
      // Same rule as the page: a preset's own keys win over the step's.
      const sim = simModel({ ...(step.sim ?? {}), ...(variant.defaults ?? {}) }, name, 0);
      const filled = fillLive(text, sim);
      if (filled.includes("?") && !text.includes("?")) throw new Error(`step ${k}: the model does not return every number the narration quotes`);
      return filled;
    });
  }
  return out;
}

/**
 * For each preset, each step's live-number signature at that preset's defaults ("" when the
 * narration quotes none). Stored on the clip as `live`; the page skips a clip whose numbers have moved.
 */
export function liveSignatures(config, simModel = null) {
  const variants = Array.isArray(config?.variants) && config.variants.length ? config.variants : [{ name: "default", defaults: {} }];
  const out = {};
  for (const variant of variants) {
    const name = String(variant.name);
    out[name] = (config.steps ?? []).map((step) => {
      const text = String(step?.narration ?? "");
      if (!hasLive(text) || typeof simModel !== "function") return "";
      return liveSignature(text, simModel({ ...(step.sim ?? {}), ...(variant.defaults ?? {}) }, name, 0));
    });
  }
  return out;
}

function parseArgs(argv) {
  const opts = { html: null, out: null, voice: "af_heart", speed: 0.95, dryRun: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--out") opts.out = argv[++i] ?? null;
    else if (a === "--voice") opts.voice = argv[++i] ?? opts.voice;
    else if (a === "--speed") opts.speed = Number(argv[++i]) || opts.speed;
    else if (a === "--dry-run") opts.dryRun = true;
    else if (a === "-h" || a === "--help") opts.help = true;
    else if (a === "--from-html") opts.html = argv[++i] ?? null;
    else if (!a.startsWith("--") && !opts.html) opts.html = a;
  }
  return opts;
}

function pcmToWav(samples, rate) {
  const wav = Buffer.alloc(44 + samples.length * 2);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + samples.length * 2, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) {
    wav.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32767))), 44 + i * 2);
  }
  return wav;
}

/** AAC when an encoder is on the machine (afconvert or ffmpeg), plain WAV otherwise. */
function compress(wav, tag) {
  const base = join(tmpdir(), `ride-voice-${process.pid}-${tag}`);
  const wavPath = `${base}.wav`;
  const m4aPath = `${base}.m4a`;
  try {
    writeFileSync(wavPath, wav);
    for (const [cmd, args] of [
      ["afconvert", ["-f", "m4af", "-d", "aac", "-b", "64000", wavPath, m4aPath]],
      ["ffmpeg", ["-y", "-loglevel", "error", "-i", wavPath, "-c:a", "aac", "-b:a", "64k", m4aPath]],
    ]) {
      try {
        execFileSync(cmd, args, { stdio: "ignore" });
        return { bytes: readFileSync(m4aPath), type: "audio/mp4" };
      } catch {
        /* try the next encoder */
      }
    }
    return { bytes: wav, type: "audio/wav" };
  } finally {
    rmSync(wavPath, { force: true });
    rmSync(m4aPath, { force: true });
  }
}

async function synthesize(tts, narration, { voice, speed, tag }) {
  const spoken = normalizeSpokenText(narration);
  if (!spoken) return null;
  const res = await tts.generate(spoken, { voice, speed });
  const rate = res.sampling_rate;
  const lead = Math.round(0.15 * rate);
  const tail = Math.round(0.35 * rate);
  const fade = Math.min(Math.round(0.02 * rate), Math.floor(res.audio.length / 2));
  const all = new Float32Array(lead + res.audio.length + tail);
  all.set(res.audio, lead);
  for (let i = 0; i < fade; i++) {
    all[lead + i] *= i / fade;
    all[lead + res.audio.length - 1 - i] *= i / fade;
  }
  const { bytes, type } = compress(pcmToWav(all, rate), tag);
  return { duration: Number((all.length / rate).toFixed(3)), type, audio: bytes.toString("base64"), text: normalizeDisplayText(narration) };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help || !opts.html) {
    console.log("usage: node scripts/studio-voice.mjs dist/<slug>.html [--out voice.json] [--voice af_heart] [--speed 0.95] [--dry-run]");
    process.exit(opts.help ? 0 : 2);
  }
  const htmlPath = resolve(opts.html);
  if (!existsSync(htmlPath)) throw new Error(`page not found: ${htmlPath} — build it first`);
  const config = parseStudioConfigFromHtml(readFileSync(htmlPath, "utf8"));
  if (!config) throw new Error("no STUDIO_CONFIG in the page");
  // The ride's folder: examples/<slug>/ in this repo, or the folder beside dist/ for a ride kept elsewhere.
  const { exampleDir } = reviewPaths(htmlPath);
  const slug = basename(htmlPath, ".html");
  const modelPath = exampleDir ? join(exampleDir, "model.mjs") : null;
  const simModel = modelPath && existsSync(modelPath) ? (await import(pathToFileURL(modelPath).href)).simModel : null;
  const perVariant = narrationByVariant(config, simModel);
  const signatures = liveSignatures(config, simModel);
  const outPath = resolve(opts.out ?? join(exampleDir ?? join(dirname(htmlPath), "..", "examples", slug), "voice.json"));

  if (opts.dryRun) {
    const [first] = Object.values(perVariant);
    let total = 0;
    first.forEach((text, k) => {
      const spoken = normalizeSpokenText(text);
      const secs = estimateSeconds(spoken);
      total += secs;
      console.log(`step ${k}  ~${secs.toFixed(0)} s\n  ${spoken}\n`);
    });
    console.log(`${first.length} steps, about ${Math.round(total)} s of narration. Nothing written (dry run).`);
    return;
  }

  let KokoroTTS;
  try {
    ({ KokoroTTS } = await import("kokoro-js"));
  } catch {
    console.error(
      "studio-voice: kokoro-js is not installed.\n" +
        "  npm install --no-save kokoro-js     (downloads the Kokoro model on first use)\n" +
        "Recorded narration is optional — without voice.json the page reads captions with the browser's own voice.",
    );
    process.exit(1);
  }
  if (!existsSync(dirname(outPath))) mkdirSync(dirname(outPath), { recursive: true });
  const tts = await KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", { dtype: "q8", device: "cpu" });

  const cache = new Map();
  const variants = {};
  for (const [name, list] of Object.entries(perVariant)) {
    variants[name] = [];
    for (let k = 0; k < list.length; k++) {
      const key = normalizeSpokenText(list[k]);
      if (!cache.has(key)) {
        const clip = await synthesize(tts, list[k], { voice: opts.voice, speed: opts.speed, tag: `${name}-${k}` });
        cache.set(key, clip);
        if (clip) console.log(`  step ${k} (${name})  ${clip.duration.toFixed(1)} s  ${clip.type}`);
      }
      const clip = cache.get(key);
      const live = signatures[name]?.[k];
      variants[name].push(clip && live ? { ...clip, live } : clip);
    }
  }
  writeFileSync(outPath, JSON.stringify({ voice: opts.voice, variants }));
  console.log(`studio-voice: wrote ${relative(process.cwd(), outPath)} (${cache.size} clips). Rebuild the page to embed them.`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`studio-voice: ${err?.message ?? err}`);
    process.exit(1);
  });
}

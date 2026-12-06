import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, beforeEach, describe, it } from "node:test";
import { studioPage } from "../src/studio/director.mjs";
import { SHOT_NAMES, STAMP_NAME, pageFingerprint, parseStudioConfigFromHtml, sha256 } from "./check-studio.mjs";
import { MAX_REVIEW_ROUNDS, SOURCE_FILES, buildReviewBrief, computeLocks, looksLikeSelfReview, parseReply, reviewPaths, sealReview, verifyReview } from "./studio-review.mjs";

const TMP = mkdtempSync(join(tmpdir(), "ride-review-test-"));
after(() => rmSync(TMP, { recursive: true, force: true }));

const narration = "The chain hauls the train up at walking pace, and every metre it climbs is energy stored for later.";
let root;
let html;
let n = 0;

/** A repo-shaped sandbox: dist/demo.html, examples/demo/*, shots/demo/* + a valid gate stamp. */
function sandbox() {
  root = join(TMP, `case-${n++}`);
  mkdirSync(join(root, "dist"), { recursive: true });
  mkdirSync(join(root, "examples", "demo"), { recursive: true });
  mkdirSync(join(root, "shots", "demo"), { recursive: true });
  html = join(root, "dist", "demo.html");
  writeFileSync(
    html,
    studioPage({
      title: "How a Demo Ride Works",
      sceneId: "demo",
      variants: [{ name: "warm", label: "Warm day", defaults: { rolling: 1.2 } }],
      controls: [{ id: "liftHeight", label: "Lift height", min: 24, max: 44, step: 1, unit: " m" }],
      steps: [
        { tab: "The ride", title: "A train with no engine", narration, callouts: [{ target: "train", label: "Six cars" }] },
        { tab: "Tune it", title: "Your turn", narration, tryOut: { prompt: "Raise the lift.", check: () => false, successText: "Weightless." } },
      ],
      modelSrc: "",
      engineBundle: "",
    }),
  );
  for (const f of SOURCE_FILES) writeFileSync(join(root, "examples", "demo", f), `// ${f}\n`);
  for (const s of SHOT_NAMES) writeFileSync(join(root, "shots", "demo", s), `png:${s}`);
  stamp();
}
const stamp = () => writeFileSync(join(root, "shots", "demo", STAMP_NAME), JSON.stringify({ sha256: sha256(readFileSync(html)) }));
const pass = (who) => ({ reviewedBy: who, verdict: "pass", blockers: [], nits: [] });

function writeReview(mutate = (r) => r) {
  const { skeleton } = buildReviewBrief(html);
  const review = { ...skeleton, conceptual: pass("fresh-context subagent A"), visual: pass("fresh-context subagent B") };
  writeFileSync(join(root, "examples", "demo", "review.json"), JSON.stringify(mutate(review) ?? review, null, 2));
}

beforeEach(sandbox);

describe("reviewPaths / computeLocks", () => {
  it("finds the conventional folders from the page path", () => {
    const p = reviewPaths(html);
    assert.equal(p.slug, "demo");
    assert.equal(p.exampleDir, join(root, "examples", "demo"));
    assert.equal(p.shotsDir, join(root, "shots", "demo"));
    assert.equal(p.reviewPath, join(root, "examples", "demo", "review.json"));
  });
  it("locks the page, every source and every screenshot", () => {
    const { locks, problems } = computeLocks(reviewPaths(html));
    assert.deepEqual(problems, []);
    assert.equal(locks.html, pageFingerprint(readFileSync(html)));
    assert.deepEqual(Object.keys(locks.sources), SOURCE_FILES);
    assert.deepEqual(Object.keys(locks.shots), SHOT_NAMES);
  });
});

describe("brief", () => {
  it("produces two different reviewer prompts and a locked skeleton", () => {
    const res = buildReviewBrief(html);
    assert.equal(res.ok, true);
    assert.match(res.conceptual, /Ride Physics & Concept Auditor/);
    assert.match(res.visual, /Visual Design Director/);
    for (const prompt of [res.conceptual, res.visual]) {
      assert.match(prompt, /You did not build this page/);
      assert.match(prompt, /How a Demo Ride Works/);
      assert.match(prompt, /A train with no engine/);
      assert.match(prompt, /Lift height \(24–44 m\)/);
      assert.match(prompt, /"verdict": "pass" \| "blockers"/);
    }
    assert.match(res.conceptual, /model\.test\.mjs/);
    assert.match(res.visual, /step0-dark\.png/);
    assert.equal(res.skeleton.reviewer, "independent");
    assert.equal(res.skeleton.round, 1);
    assert.equal(res.skeleton.locks.html, pageFingerprint(readFileSync(html)));
  });
  it("refuses without a gate stamp", () => {
    rmSync(join(root, "shots", "demo", STAMP_NAME));
    const res = buildReviewBrief(html);
    assert.equal(res.ok, false);
    assert.match(res.problems.join("\n"), /no gate stamp/);
  });
  it("refuses when the page changed after the gate", () => {
    writeFileSync(html, readFileSync(html, "utf8") + "\n<!-- edit -->");
    const res = buildReviewBrief(html);
    assert.equal(res.ok, false);
    assert.match(res.problems.join("\n"), /changed after the Chrome gate/);
  });
  it("refuses when a screenshot is missing", () => {
    rmSync(join(root, "shots", "demo", "mid-focus.png"));
    assert.match(buildReviewBrief(html).problems.join("\n"), /missing screenshot mid-focus\.png/);
  });
  it(`allows ${MAX_REVIEW_ROUNDS} rounds and no more`, () => {
    assert.equal(buildReviewBrief(html, { round: 2 }).ok, true);
    const third = buildReviewBrief(html, { round: 3 });
    assert.equal(third.ok, false);
    assert.match(third.problems[0], /at most 2 review rounds/);
  });
});

describe("verify", () => {
  it("accepts an independent review with both sections passing", () => {
    writeReview();
    const res = verifyReview(html);
    assert.deepEqual(res.errors, []);
    assert.equal(res.ok, true);
  });
  it("needs a review file", () => {
    assert.match(verifyReview(html).errors.join("\n"), /no review at/);
  });
  it("rejects a self-review", () => {
    writeReview((r) => void (r.reviewer = "author"));
    assert.match(verifyReview(html).errors.join("\n"), /"reviewer" must be "independent"/);
    writeReview((r) => void (r.visual.reviewedBy = "the author, same session"));
    assert.match(verifyReview(html).errors.join("\n"), /author cannot review/);
    writeReview((r) => void (r.conceptual.reviewedBy = ""));
    assert.match(verifyReview(html).errors.join("\n"), /"reviewedBy" is empty/);
  });
  it("does not mistake a reviewer who says they are not the author for the author", () => {
    for (const who of ["fresh-context subagent", "fresh-context subagent (Ride Physics & Concept Auditor), not the author", "Visual Design Director review, independent of the author", "reviewer B, never the author"]) {
      assert.equal(looksLikeSelfReview(who), false, who);
    }
    for (const who of ["the author", "author, second pass", "self-review", "same session as the build", "not the author's colleague but the author"]) {
      assert.equal(looksLikeSelfReview(who), true, who);
    }
    writeReview((r) => void (r.visual.reviewedBy = "fresh-context subagent, independent of the author"));
    assert.deepEqual(verifyReview(html).errors, []);
  });
  it("rejects open blockers and non-pass verdicts", () => {
    writeReview((r) => void (r.conceptual = { reviewedBy: "A", verdict: "blockers", blockers: [{ where: "step 2", problem: "86 km/h is not asserted", fix: "add a test" }], nits: [] }));
    const errors = verifyReview(html).errors.join("\n");
    assert.match(errors, /open blocker at step 2: 86 km\/h is not asserted/);
    assert.match(errors, /verdict is "blockers"/);
  });
  it("rejects a missing section", () => {
    writeReview((r) => void delete r.visual);
    assert.match(verifyReview(html).errors.join("\n"), /no "visual" section/);
  });
  it("rejects a third round", () => {
    writeReview((r) => void (r.round = 3));
    assert.match(verifyReview(html).errors.join("\n"), /"round" must be 1–2/);
  });
  it("is void once a source changes", () => {
    writeReview();
    writeFileSync(join(root, "examples", "demo", "model.mjs"), "// edited after review\n");
    assert.match(verifyReview(html).errors.join("\n"), /model\.mjs has changed since it was reviewed/);
  });
  it("is void once a screenshot changes", () => {
    writeReview();
    writeFileSync(join(root, "shots", "demo", "final-step.png"), "png:new");
    assert.match(verifyReview(html).errors.join("\n"), /screenshot final-step\.png has changed/);
  });
  it("is void once the page is rebuilt differently", () => {
    writeReview();
    writeFileSync(html, readFileSync(html, "utf8").replace("A train with no engine", "A train with an engine"));
    stamp();
    assert.match(verifyReview(html).errors.join("\n"), /html lock mismatch/);
  });
  it("stays valid when only recorded narration is embedded afterwards", () => {
    writeReview();
    const text = readFileSync(html, "utf8");
    const config = parseStudioConfigFromHtml(text);
    config.voice = { voice: "af_heart", variants: { warm: [{ duration: 6, type: "audio/wav", audio: "AAAA", text: "hi" }] } };
    const marker = "const STUDIO_CONFIG = ";
    const start = text.indexOf(marker);
    const end = text.indexOf("\n", start);
    writeFileSync(html, text.slice(0, start) + marker + JSON.stringify(config) + ";" + text.slice(end));
    assert.notEqual(sha256(readFileSync(html)), sha256(Buffer.from(text)), "the bytes did change");
    assert.match(verifyReview(html).errors.join("\n"), /changed after the Chrome gate/, "the gate must re-stamp the voiced page");
    stamp();
    const res = verifyReview(html);
    assert.deepEqual(res.errors, []);
  });
  it("surfaces nits without failing", () => {
    writeReview((r) => void r.visual.nits.push({ where: "step 0", note: "plinth could be a touch darker" }));
    const res = verifyReview(html);
    assert.equal(res.ok, true);
    assert.match(res.nits[0], /plinth could be a touch darker/);
  });
});

describe("seal", () => {
  const reply = (file, body) => {
    const p = join(root, file);
    writeFileSync(p, body);
    return p;
  };
  const skeleton = () => writeFileSync(join(root, "examples", "demo", "review.json"), JSON.stringify(buildReviewBrief(html).skeleton));

  it("parseReply tolerates prose and code fences around the JSON", () => {
    const r = parseReply('Here you go:\n```json\n{ "reviewedBy": "fresh", "verdict": "pass", "blockers": [], "nits": [{ "where": "x", "note": "y" }] }\n```\n');
    assert.deepEqual(r, { reviewedBy: "fresh", verdict: "pass", blockers: [], nits: [{ where: "x", note: "y" }] });
    assert.throws(() => parseReply("no json here"), /no JSON object/);
  });

  it("fills the skeleton from two reply files and verifies", () => {
    skeleton();
    const res = sealReview(html, {
      conceptual: reply("c.json", JSON.stringify(pass("fresh-context subagent A"))),
      visual: reply("v.json", JSON.stringify(pass("fresh-context subagent B"))),
    });
    assert.deepEqual(res.errors, []);
    assert.equal(verifyReview(html).ok, true);
  });

  it("keeps the locks from brief time, so an edit made while reviewers worked is caught", () => {
    skeleton();
    writeFileSync(join(root, "examples", "demo", "scene.mjs"), "// changed while the reviewers were reading\n");
    const res = sealReview(html, {
      conceptual: reply("c.json", JSON.stringify(pass("A"))),
      visual: reply("v.json", JSON.stringify(pass("B"))),
    });
    assert.equal(res.ok, false);
    assert.match(res.errors.join("\n"), /scene\.mjs has changed since it was reviewed/);
  });

  it("reports blockers from a reply", () => {
    skeleton();
    const res = sealReview(html, {
      conceptual: reply("c.json", JSON.stringify({ reviewedBy: "A", verdict: "blockers", blockers: [{ where: "step 1", problem: "wrong sign", fix: "flip it" }], nits: [] })),
      visual: reply("v.json", JSON.stringify(pass("B"))),
    });
    assert.equal(res.ok, false);
    assert.match(res.errors.join("\n"), /open blocker at step 1: wrong sign/);
  });

  it("needs the skeleton that brief writes", () => {
    assert.throws(() => sealReview(html, { conceptual: reply("c.json", "{}") }), /Run `brief` first/);
  });
});

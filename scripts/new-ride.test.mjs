import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, describe, it } from "node:test";
import { FAMILIES } from "../src/studio/router.mjs";
import { auditStoryboard, parseStudioConfigFromHtml } from "./check-studio.mjs";
import { STARTER_FILES, parseArgs, planScaffold, rewriteStarter, sanitizeSlug, scaffold, srcSpecifier, titleFor } from "./new-ride.mjs";

const ROOT = resolve(import.meta.dirname, "..");
const TMP = mkdtempSync(join(tmpdir(), "ride-scaffold-test-"));
after(() => rmSync(TMP, { recursive: true, force: true }));

describe("argument helpers", () => {
  it("parseArgs", () => {
    assert.deepEqual(parseArgs(["wooden-coaster", "--topic", "how does it work", "--family", "coaster", "--dir", "/x", "--force"]), {
      slug: "wooden-coaster",
      topic: "how does it work",
      family: "coaster",
      from: null,
      dir: "/x",
      force: true,
      help: false,
    });
  });
  it("sanitizeSlug", () => {
    assert.equal(sanitizeSlug("  Wooden Coaster!! "), "wooden-coaster");
    assert.equal(sanitizeSlug("a__b--c"), "a-b-c");
    assert.equal(sanitizeSlug("???"), "");
  });
  it("titleFor", () => {
    assert.equal(titleFor("drop-tower", "how does a drop tower work?"), "How does a drop tower work");
    assert.equal(titleFor("drop-tower", null), "Drop Tower");
    assert.equal(titleFor("x", "a very long request that rambles on well past the length a page title can reasonably carry"), "X");
  });
  it("srcSpecifier is relative inside the repo and absolute outside it", () => {
    assert.equal(srcSpecifier(join(ROOT, "examples", "new-thing")), "../../src");
    assert.equal(srcSpecifier(join(TMP, "anywhere")), join(ROOT, "src").split("\\").join("/"));
  });
});

describe("planScaffold", () => {
  it("follows the router when it is confident", () => {
    const plan = planScaffold({ topic: "how does a drop tower work" });
    assert.equal(plan.family, "tower");
    assert.equal(plan.from, "drop-tower");
    assert.equal(plan.forced, false);
  });
  it("refuses to guess", () => {
    assert.throws(() => planScaffold({ topic: "how does a jet engine work" }), /Not a ride topic/);
    assert.throws(() => planScaffold({ topic: "how do bumper cars work" }), /no model for this/);
    assert.throws(() => planScaffold({ topic: "" }), /--topic/);
    assert.throws(() => planScaffold({ topic: "carousel or pendulum" }), /more than one kind of ride/);
  });
  it("lets --family and --from override", () => {
    assert.equal(planScaffold({ topic: "something vague", family: "pendulum" }).from, "swinging-ship");
    assert.equal(planScaffold({ topic: "", from: "launch-loop-coaster" }).from, "launch-loop-coaster");
    assert.throws(() => planScaffold({ topic: "x", family: "submarine" }), /unknown/);
    assert.throws(() => planScaffold({ topic: "x", from: "no-such-example" }), /no such example/);
  });
});

describe("rewriteStarter", () => {
  const ctx = { from: "lift-hill-coaster", slug: "wooden-twister", title: 'The "Twister"', destDir: join(ROOT, "examples", "wooden-twister"), draft: "forked from examples/lift-hill-coaster" };
  it("rewrites slug, title and the draft stamp in build.mjs", () => {
    const src = [
      "// Run: node examples/lift-hill-coaster/build.mjs",
      'import { buildStudio } from "../../src/studio/build.mjs";',
      "export const page = {",
      '  slug: "lift-hill-coaster",',
      '  title: "How a Roller Coaster Works",',
      "  steps: [{ title: \"A train with no engine\" }],",
      "};",
    ].join("\n");
    const out = rewriteStarter("build.mjs", src, ctx);
    assert.match(out, /node examples\/wooden-twister\/build\.mjs/);
    assert.match(out, /slug: "wooden-twister",\n  draft: "forked from examples\/lift-hill-coaster",/);
    assert.match(out, /title: "The \\"Twister\\"",/);
    assert.match(out, /title: "A train with no engine"/, "only the page title is replaced");
  });
  it("only touches imports in the other files", () => {
    const out = rewriteStarter("model.mjs", 'import { G0 } from "../../src/sim/index.mjs";\nexport const slug = "x";\n', { ...ctx, destDir: join(TMP, "out") });
    assert.match(out, new RegExp(`from "${join(ROOT, "src").split("\\").join("/")}/sim/index\\.mjs"`));
    assert.match(out, /export const slug = "x";/);
  });
  it("fails loudly if an example's build.mjs has no slug line", () => {
    assert.throws(() => rewriteStarter("build.mjs", "export const page = {};", ctx), /no `slug: "…"` line/);
  });
});

describe("scaffold → test → build, for every family", () => {
  for (const kit of Object.values(FAMILIES)) {
    it(`${kit.id}: forks examples/${kit.example} into a draft that runs`, () => {
      const dir = join(TMP, `${kit.id}-ride`);
      const res = scaffold({ slug: `${kit.id}-ride`, topic: null, family: kit.id, dir });
      assert.equal(res.from, kit.example);
      for (const f of STARTER_FILES) assert.ok(existsSync(join(dir, f)), f);

      // the forked model still passes its own tests from the new location
      execFileSync(process.execPath, ["--test", join(dir, "model.test.mjs")], { stdio: "pipe" });

      // and builds a page beside itself
      execFileSync(process.execPath, [join(dir, "build.mjs")], { stdio: "pipe" });
      assert.equal(res.html, join(dir, "dist", `${kit.id}-ride.html`));
      const config = parseStudioConfigFromHtml(readFileSync(res.html, "utf8"));
      assert.equal(config.sceneId, `${kit.id}-ride`);
      assert.match(config.draft, new RegExp(`forked from examples/${kit.example}`));

      // which the gate will refuse until the storyboard is rewritten
      assert.ok(auditStoryboard(config).failures.some((f) => /still a draft/.test(f)));
    });
  }

  it("does not overwrite a folder that already has files", () => {
    const dir = join(TMP, "taken");
    scaffold({ slug: "taken", family: "coaster", dir });
    assert.throws(() => scaffold({ slug: "taken", family: "coaster", dir }), /not empty/);
    assert.doesNotThrow(() => scaffold({ slug: "taken", family: "coaster", dir, force: true }));
  });

  it("will not fork an example onto itself", () => {
    assert.throws(() => scaffold({ slug: "lift-hill-coaster", family: "coaster" }), /is the example itself/);
  });
});

describe("CLI", () => {
  it("prints the family, the kit and exact next commands", () => {
    const dir = join(TMP, "cli");
    const out = execFileSync(process.execPath, [join(ROOT, "scripts", "new-ride.mjs"), "loop-study", "--topic", "why are coaster loops teardrop shaped", "--dir", dir], { encoding: "utf8" });
    assert.match(out, /Ride family: Launched coaster and inversions/);
    assert.match(out, /Forked:\s+examples\/launch-loop-coaster/);
    assert.match(out, /Physics:\s+TrackBuilder, simulateCoaster/);
    assert.ok(out.includes(join(ROOT, "scripts", "check-studio.mjs")));
    assert.ok(out.includes(join(dir, "dist", "loop-study.html")));
  });
  it("exits 1 with the router's reason when it cannot place the topic", () => {
    assert.throws(
      () => execFileSync(process.execPath, [join(ROOT, "scripts", "new-ride.mjs"), "x", "--topic", "how does a jet engine work", "--dir", join(TMP, "nope")], { encoding: "utf8", stdio: "pipe" }),
      /Not a ride topic/,
    );
    assert.equal(existsSync(join(TMP, "nope")), false);
  });
});

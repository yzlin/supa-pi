import { describe, expect, it } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";

const extensionsDir = import.meta.dir;
const relativeImport =
  /(?:\bfrom|\bimport\s*\(?|\brequire\()\s*["'](\.{1,2}\/[^"']+)["']/g;

const isSource = (name: string) =>
  name.endsWith(".ts") && !name.endsWith(".test.ts");

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    if (name === "node_modules" || name.startsWith(".tmp")) {
      return [];
    }
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      return sourceFiles(path);
    }
    return isSource(name) ? [path] : [];
  });

// Pure: the import violations in one source file of extension `owner`.
// A top-level single-file extension has owner "" and may import other
// top-level files and shared/, but no extension directory. shared/ may import
// only shared/.
export const siblingImports = (
  owner: string,
  file: string,
  source: string,
): string[] =>
  [...source.matchAll(relativeImport)].flatMap(([, specifier]) => {
    const parts = relative(
      extensionsDir,
      resolve(dirname(file), specifier),
    ).split(sep);
    const top = parts[0];
    const allowed =
      top === owner ||
      top === "shared" ||
      top === ".." ||
      (owner === "" && parts.length === 1);
    return allowed
      ? []
      : [`${relative(extensionsDir, file)} imports ${specifier}`];
  });

describe("extension import boundaries", () => {
  it("flags sibling imports from directory, top-level, and shared files", () => {
    const rtk = join(extensionsDir, "rtk", "index.ts");
    expect(
      siblingImports("rtk", rtk, 'import x from "../tool-display/config";'),
    ).toEqual(["rtk/index.ts imports ../tool-display/config"]);
    expect(siblingImports("rtk", rtk, 'import "../tool-display/x";')).toEqual([
      "rtk/index.ts imports ../tool-display/x",
    ]);
    const handoff = join(extensionsDir, "handoff.ts");
    expect(
      siblingImports("", handoff, 'import x from "./subagent/index";'),
    ).toEqual(["handoff.ts imports ./subagent/index"]);
    const shared = join(extensionsDir, "shared", "a.ts");
    expect(siblingImports("shared", shared, 'import "../rtk/x";')).toEqual([
      "shared/a.ts imports ../rtk/x",
    ]);
  });

  it("allows own files, shared/, and files outside extensions/", () => {
    const rtk = join(extensionsDir, "rtk", "index.ts");
    expect(
      siblingImports(
        "rtk",
        rtk,
        'import a from "./a";\nimport b from "../shared/b";\nimport c from "../../package.json";',
      ),
    ).toEqual([]);
    const handoff = join(extensionsDir, "handoff.ts");
    expect(
      siblingImports(
        "",
        handoff,
        'import a from "./uv";\nimport b from "./shared/review-targets";',
      ),
    ).toEqual([]);
  });

  it("no extension source imports a sibling extension", () => {
    const violations = readdirSync(extensionsDir).flatMap((name) => {
      const path = join(extensionsDir, name);
      if (statSync(path).isDirectory()) {
        return sourceFiles(path).flatMap((file) =>
          siblingImports(name, file, readFileSync(file, "utf8")),
        );
      }
      return isSource(name)
        ? siblingImports("", path, readFileSync(path, "utf8"))
        : [];
    });
    // Fix: copy the minimal logic into the importing extension. Move it to
    // extensions/shared/ only when the user asks for that refactor.
    expect(violations).toEqual([]);
  });
});

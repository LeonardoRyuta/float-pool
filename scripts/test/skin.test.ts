// The look lives in web/src/skin/. Anywhere else a colour, a font family or a font size of its own would survive the next look,
// so none may stand there: only the variables.
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const SRC = fileURLToPath(new URL("../../web/src/", import.meta.url));
/** All 148 names of CSS Color 4. */
const NAMES = `
  aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue
  chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey
  darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray
  darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia
  gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender
  lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink
  lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta
  maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise
  mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid
  palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red
  rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow
  springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen
`.trim().split(/\s+/);
const named = new RegExp(`(?<![\\w-])(?:${NAMES.join("|")})(?![\\w-])`, "i");
/** What a value may be instead of one of its own. */
const FREE = /^(?:var\(--[\w-]+\)|inherit|initial|unset)$/;

const uncommented = (text: string, css: boolean) => {
  const plain = text.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
  return css ? plain : plain.replace(/(^|[^:"'`\w])\/\/[^\n]*/g, "$1");
};

/** The findings in one file, as "line: what". */
export function ownLook(name: string, source: string): string[] {
  const css = name.endsWith(".css");
  const text = uncommented(source, css);
  const found: [number, string][] = [];
  const all = (re: RegExp, what: (m: RegExpExecArray) => string | false) => {
    for (const m of text.matchAll(re)) {
      const said = what(m as RegExpExecArray);
      if (said) found.push([text.slice(0, m.index).split("\n").length, said]);
    }
  };
  if (css) {
    // Selectors have a # as well, so only the values are read.
    all(/([\w-]+)\s*:\s*([^;{}]+)(?=[;}])/g, ([, property, raw]) => {
      const value = raw!.trim().replace(/\s*!important$/, "");
      if (/#[\da-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/i.test(value)) return `colour in ${property}: ${value}`;
      if (/color|background|border|outline|fill|stroke|shadow|decoration|emphasis|rule|filter|mask|^--/.test(property!) && named.test(value)) return `colour in ${property}: ${value}`;
      if (property === "font-family" && !FREE.test(value)) return `font family: ${value}`;
      if (property === "font-size" && !FREE.test(value)) return `font size: ${value}`;
      if (property === "font" && !/^inherit$/.test(value) && !(/var\(--size-[\w-]+\)/.test(value) && /var\(--font-[\w-]+\)$/.test(value))) return `font: ${value}`;
      return false;
    });
    all(/@font-face/g, () => "a font face");
    return found.map(([line, what]) => `${line}: ${what}`);
  }
  all(/["'`]#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})["'`]|\b(?:rgba?|hsla?|oklch)\(\s*\d/gi, (m) => `colour: ${m[0]}`);
  all(/\b(?:color|background(?:Color)?|borderColor|fill|stroke)\s*[:=]\s*\{?\s*["'`]([^"'`]+)["'`]/g, (m) => !/^(?:var\(--[\w-]+\)|currentColor|none|inherit|transparent)$/.test(m[1]!) && `colour: ${m[0]}`);
  all(/\b\w*(?:color|background|border|outline|shadow|decoration)\w*\s*[:=]\s*\{?\s*["'`]([^"'`]+)["'`]/gi, (m) => named.test(m[1]!) && `colour: ${m[0]}`);
  all(/\bfont(?:Size|Family)?\s*:\s*(?:["'`]([^"'`]+)["'`]|\d[\d.]*)/g, (m) => !FREE.test(m[1] ?? "") && `font: ${m[0]}`);
  all(/\bfont(?:Size|Family)=/g, (m) => `font: ${m[0]}`);
  return found.map(([line, what]) => `${line}: ${what}`);
}

const files = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? files(path) : /\.(css|tsx?)$/.test(name) ? [path] : [];
});

test("no colour, font family or font size outside web/src/skin", () => {
  const read = files(SRC).map((path) => [relative(SRC, path).replaceAll("\\", "/"), path] as const).filter(([name]) => !name.startsWith("skin/"));
  assert.ok(read.length > 60 && read.some(([name]) => name === "ui/ui.css"), "the files were found");
  assert.deepEqual(read.flatMap(([name, path]) => ownLook(name, readFileSync(path, "utf8")).map((hit) => `${name}:${hit}`)), []);
});

test("a planted one is found, whichever way it is written", () => {
  for (const planted of [
    ".a { color: #a3142b; }", ".a { background: rgb(1 2 3 / .5) }", ".a { border: 1px solid red; }", ".a { box-shadow: 0 0 4px rgba(0,0,0,.2); }", ":root { --mine: darkgreen; }",
    ".a { font-size: 17px; }", ".a { font-size: 1.1em; }", ".a { font-size: clamp(16px, 2vw, 20px); }", ".a { font-family: Georgia; }", ".a { font: 600 18px/1.2 Archivo; }",
    ".a { font: 600 var(--size-body)/1.2 Georgia; }", '@font-face { src: url("x") }', "@media (max-width: 9px) { .a { color: hsl(1 2% 3%); } }",
  ]) assert.equal(ownLook("planted.css", planted).length, 1, planted);
  for (const planted of ['<p style={{ color: "#fff" }} />', '<path fill="#2743c9" />', "<p style={{ fontSize: 18 }} />", '<p style={{ fontFamily: "Arial" }} />', '<path stroke="red" />'])
    assert.ok(ownLook("planted.tsx", planted).length, planted);
});

test("every named colour is found, in a style sheet and in a component", () => {
  assert.equal(new Set(NAMES).size, 148);
  for (const name of NAMES) {
    assert.equal(ownLook("planted.css", `.a { border-color: ${name}; }`).length, 1, name);
    assert.ok(ownLook("planted.tsx", `<p style={{ border: "1px solid ${name}" }} />`).length, name);
  }
  assert.equal(ownLook("planted.css", ".a { text-decoration: underline RebeccaPurple; }").length, 1);
});

test("what is no look of its own is left alone", () => {
  const css = "/* #fff, 18px */ #balance .a:hover { color: var(--ink); font: 600 var(--size-body)/1.2 var(--font-text); font-size: inherit; border: 1px solid transparent; white-space: nowrap; background: none; outline: 0 }";
  assert.deepEqual(ownLook("fine.css", css), []);
  const tsx = '// nym#7558 and #fff\nconst to = "#/app"; <path fill="currentColor" stroke="none" />; const n = "#1"; const red = 1;';
  assert.deepEqual(ownLook("fine.tsx", tsx), []);
});

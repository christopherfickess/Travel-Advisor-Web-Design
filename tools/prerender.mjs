// Makes dist/, the folder that is published: a copy of public/ with every component's
// markup already written into the pages. Search engines, link previews and slow phones
// then get the content without waiting for a script. Runs last in every build.
//
// The components are the same ones the browser uses (public/js/components). In the
// browser, a component marked data-prerendered keeps its markup and only adds its
// behaviour (see core.js). A tag without data-from, such as <gta-account>, depends on
// the visitor, so the browser still renders it.
import { cp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join } from "node:path";
import { allPages } from "./quality/site.mjs";

const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const from = at("public");
const to = at("dist");

// The little of a browser that render() needs. Anything more belongs in afterRender().
globalThis.HTMLElement = class {
  hasAttribute(name) {
    return name in this.attributes;
  }
  getAttribute(name) {
    return this.attributes[name] ?? null;
  }
};
globalThis.window = { location: { pathname: "/" } };

const load = (path) => import(pathToFileURL(join(from, "js", path)));
const { setStore } = await load("core.js");
const { content } = await load("data.js");
setStore(content);

const components = new Map();
for (const file of await readdir(join(from, "js/components"))) {
  for (const value of Object.values(await load(`components/${file}`))) if (value?.tag) components.set(value.tag, value);
}

const ENTITIES = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'" };
const parseAttributes = (source) => Object.fromEntries([...source.matchAll(/([\w-]+)(?:="([^"]*)")?/g)].map(([, name, value = ""]) => [name, value.replace(/&(?:amp|lt|gt|quot|#39);/g, (e) => ENTITIES[e])]));
const camel = (name) => name.replace(/-(\w)/g, (_, letter) => letter.toUpperCase());

// Fills every empty component tag, and then the tags inside what it rendered.
function fill(html) {
  return html.replace(/<(gta-[\w-]+)([^>]*)><\/\1>/g, (whole, tag, source) => {
    const Class = components.get(tag);
    if (!Class) throw new Error(`<${tag}> has no component in public/js/components`);
    const attributes = parseAttributes(source);
    if (!attributes["data-from"]) return whole;
    const element = new Class();
    element.attributes = attributes;
    element.dataset = Object.fromEntries(Object.entries(attributes).filter(([name]) => name.startsWith("data-")).map(([name, value]) => [camel(name.slice(5)), value]));
    if (element.data === undefined) throw new Error(`<${tag}>: nothing at data-from="${attributes["data-from"]}"`);
    return `<${tag}${source} data-prerendered>${fill(String(element.render(element.data)))}</${tag}>`;
  });
}

await rm(to, { recursive: true, force: true });
await cp(from, to, { recursive: true });

const positions = new Set();
const pages = [...allPages(to).map((path) => ({ path, file: join(to, path, "index.html") })), { path: "/404.html", file: join(to, "404.html") }];
for (const { path, file } of pages) {
  window.location.pathname = path;
  const html = fill(await readFile(file, "utf8"));
  for (const [, position] of html.matchAll(/data-position="([^"]+)"/g)) positions.add(position);
  await writeFile(file, html);
}

// City colours and photo crops are set by script, because the Content-Security-Policy
// blocks style attributes. The same values as CSS rules keep the first paint right.
const rules = [
  ...Object.entries(content.destinations).map(([slug, place]) => `:is(gta-guide, gta-destination)[data-slug="${slug}"] { --city: ${place.accent}; --city-ink: ${place.accentInk}; }`),
  ...[...positions].map((position) => `img[data-position="${position}"] { object-position: ${position}; }`),
];
const css = join(to, "css/style.css");
await writeFile(css, `${await readFile(css, "utf8")}\n/* Written by tools/prerender.mjs from js/data.js. */\n${rules.join("\n")}\n`);

console.log(`prerender: wrote ${pages.length} pages to dist/`);

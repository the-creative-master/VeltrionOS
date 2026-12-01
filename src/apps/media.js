/**
 * Gallery — preview images, audio and video that live in the filesystem.
 */
import { h, formatBytes } from "../core/dom.js";
import { icon } from "../core/icons.js";
import * as fs from "../core/fs.js";
import { on } from "../core/store.js";

const IMAGE = /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i;
const AUDIO = /\.(mp3|wav|ogg|m4a|flac)$/i;
const VIDEO = /\.(mp4|webm|ogv)$/i;

export function mount({ body, desktop, args }) {
  let items = [];
  let current = null;

  const side = h("div", { class: "sidebar" });
  const viewer = h("div", { class: "viewer" });
  const status = h("div", { class: "app-status" });
  body.append(h("div", { class: "app-pane" }, side, h("div", { class: "files-main" }, viewer, status)));

  async function scan() {
    const all = [];
    const walk = async (path) => {
      const records = await fs.list(path);
      for (const record of records) {
        if (record.type === "dir") {
          if (record.path.split("/").length < 6) await walk(record.path);
        } else if (IMAGE.test(record.name) || AUDIO.test(record.name) || VIDEO.test(record.name)) {
          all.push(record);
        }
      }
    };
    await walk("/");
    items = all;
    renderSide();
    if (!current && items.length) show(items[0]);
    if (!items.length) {
      viewer.replaceChildren(
        h("div", { class: "empty-state" }, icon("image"), h("div", {}, "No pictures or media yet"), h("div", { class: "hint" }, "Upload files from the Files app.")),
      );
      status.replaceChildren(h("span", {}, "nothing to show"));
    }
  }

  function renderSide() {
    side.replaceChildren(
      h("div", { class: "sidebar-label" }, `${items.length} media file(s)`),
      ...items.slice(0, 60).map((record) =>
        h(
          "button",
          {
            class: `sidebar-item${current?.path === record.path ? " active" : ""}`,
            type: "button",
            title: record.path,
            onclick: () => show(record),
          },
          icon(IMAGE.test(record.name) ? "image" : AUDIO.test(record.name) ? "music" : "play"),
          h("span", { class: "grow", style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, record.name),
        ),
      ),
    );
  }

  async function show(record) {
    current = record;
    renderSide();
    status.replaceChildren(h("span", {}, `${record.path} · ${formatBytes(record.size)}`));
    const blob = await fs.readBlob(record.path);
    const url = URL.createObjectURL(blob);

    if (IMAGE.test(record.name)) {
      viewer.replaceChildren(h("img", { src: url, alt: record.name }));
    } else if (VIDEO.test(record.name)) {
      const video = h("video", { src: url, controls: true, autoplay: true, style: { maxWidth: "100%", borderRadius: "12px" } });
      viewer.replaceChildren(video);
    } else if (AUDIO.test(record.name)) {
      viewer.replaceChildren(
        h(
          "div",
          { class: "card", style: { minWidth: "320px" } },
          h("div", { class: "row", style: { gap: "12px", marginBottom: "12px" } }, h("span", { class: "app-icon", style: { "--app-color": "var(--accent)" } }, icon("music")), h("div", {}, h("b", {}, record.name), h("div", { class: "hint" }, formatBytes(record.size)))),
          h("audio", { src: url, controls: true, autoplay: true, style: { width: "100%" } }),
        ),
      );
    }

    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  const off = on("fs", () => scan());
  scan();

  if (args?.path) {
    fs.stat(args.path).then((record) => {
      if (record) show(record);
    });
  }

  return () => off();
}

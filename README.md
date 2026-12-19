# Lumiverse Image Browser

**Current version:** 0.2.3

> **Private fork.** This copy of the unmaintained upstream repository carries local fixes and is installed manually with a local import.

Browse, preview, select, and safely remove unreferenced images stored by Lumiverse without opening a shell in the Docker container.

## Features

- Wide, responsive thumbnail browser in a native Lumiverse modal
- Drawer launcher, command-palette entry, and chat Extras action
- Draggable floating image icon that opens the browser directly and remembers its position
- Custom violet-to-blue stacked-photo SVG: 25 px in the drawer and 32 px in the floating widget
- **Show Widget** switch in the drawer; visibility changes immediately and is saved per account
- Paginated browsing with All, Generated, and Non-generated views and correctly filtered totals
- Remembers the last successfully loaded page for the signed-in Lumiverse account
- Remembers the selected image-type view and recently confirmed reference badges
- Full-resolution, contained image previews; stored videos use native controls
- **Preview zoom**: pinch-to-zoom and pan on touch screens, mouse-wheel zoom around the cursor, drag-to-pan when zoomed, double-click to toggle zoom, and zoom/reset buttons for images
- Videos have a **▶ Video** badge on their thumbnails, including when a still poster is shown
- Missing dimensions are read from the original media when its preview loads and appear on its card for the current browser session
- Optional single-image picker for QuickGen v0.1.7 or later, opening on Generated with full-library search, still-image filtering, and **Use image** / **Cancel** controls
- Shared image cards and thumbnail previews in both modes; select one image with its radio control in the picker, then confirm with **Use image**
- Reopening the picker from QuickGen reveals its current source image on the correct page and marks it selected; uploaded images open in Non-generated, while missing selections fall back to Generated page 1 with a notice
- Multi-selection across loaded pages in the normal management view
- **Current chat only** checkbox in the management view limits the browser to images tagged with the active chat (`owner_chat_id`). The preference is remembered per account. The checkbox is grayed out when no chat is open; the filter pauses and shows all images until a chat becomes active, then re-scopes automatically when you switch chats. Images are only listed for a chat if the host stored a `chatId` ownership tag at upload time (generated images only carry it when the generator passes it)
- Safe bulk cleanup through Lumiverse's existing `unused=true` deletion path
- **Message attachment and inline reference cleanup**: deleting an image also removes every chat message reference to it — attachments (`extra.attachments`, image or video) plus inline `<img>`/`<video>`/Markdown image references in message content and swipes (including QuickGen-inserted images), so images used in chats are actually removed from those messages and from storage instead of remaining visible
- Images still referenced elsewhere (for example a character avatar/gallery or wallpaper) remain stored and are marked as protected after a cleanup attempt

## Safety boundary

The extension requests the privileged `images` permission for image access and `ui_panels` for the optional floating widget. It never calls the force-delete Spindle methods. Before deleting, it scans the signed-in user's chats and messages for attachments and inline image/video content referencing a selected image. Matching attachments are removed through Lumiverse's own `DELETE /api/v1/chats/:chatId/messages/:messageId/attachments/:imageId` endpoint, and messages whose `swipes` contain inline references are updated through `PUT /api/v1/chats/:chatId/messages/:messageId` with only those image/video tags stripped (both endpoints emit `MESSAGE_EDITED` so open chats refresh). A cleanup request is then sent separately for each selected asset, and Lumiverse's own `deleteImageIfUnreferenced()` check decides whether the original, thumbnails, and database row may be removed. Removing the last reference can delete an otherwise-unreferenced image directly; the extension verifies the image is gone before counting it as deleted.

Reference status is not currently exposed as a non-destructive Spindle query. Images therefore begin with unknown status; an image that Lumiverse refuses to delete is marked **Referenced** and that observation is cached for the signed-in account for up to 90 days (at most 2,000 records). The badge tooltip explains that the cached status may have changed and the image can be checked again.

## Account storage

The last page, image filter, widget visibility, and reference cache are persisted through `spindle.userStorage` in `state.json` under `{DATA_DIR}/users/{userId}/extensions/image_browser/`. The backend uses the authenticated sender's user ID for every read and write, including globally installed extensions. Each account has separate state, available on its other browsers and devices when Image Browser is reopened. Updates are serialized per account and reference changes are merged so concurrent tabs do not overwrite unrelated entries; the last saved value for each preference wins.

Image Browser does not directly read or write browser localStorage. Lumiverse manages the floating widget's position with a stable geometry key. Existing browser preferences are not migrated. If storage is unavailable, browsing and safe deletion remain available with a visible warning; reopen the browser to retry loading preferences.

## Install

Install the extension from:

```text
https://github.com/WanderingMonk8/image-browser-fork
```

Then enable it and grant the **Images** permission. Grant **UI panels** to use the floating widget, which is shown by default. Click its image icon to open Image Browser, drag it to reposition it, or turn off **Show Widget** in the drawer to hide it. The drawer launcher remains available if UI panels is not granted.

The extension targets Lumiverse **1.1.6 or newer**, matching the host APIs used and verified during development.

For local development, place or clone the repository under Lumiverse's `data/extensions/` directory and use **Extensions → Add Extension → Import Local**. A ready-to-import `lumiverse-image-browser-<version>.zip` with the same contents is generated in the repository root.

## Development

The project is dependency-free and uses Node.js 20 or later.

```bash
npm run check
```

`npm run build` emits a self-contained frontend bundle, the backend entry, and a standalone `image-browser.svg` into `dist/`. The icon's editable vector source is `src/icon.js`; each UI surface uses its own size and gradient ID. Commit the built files before publishing because Lumiverse installs the repository contents directly.

## Known boundaries

- Accurate reference badges cannot be displayed before a safe deletion attempt with the current public Spindle API.
- In the normal management view, search filters the currently loaded page; use the page controls to browse the rest of the collection. In the QuickGen picker, search covers the full library of still images.
- The extension uses Lumiverse's authenticated image URLs and must run inside the signed-in Lumiverse application.
- Message reference cleanup scans the signed-in user's chats and their messages through the host's authenticated REST endpoints. Supported inline references are HTML `<img>`/`<video>` tags and Markdown images; an image id mentioned only as plain prose text is left alone and the image stays protected.

## Version history

- **0.2.3** — Made message reference cleanup much faster: scans the active chat and the image's owner chat first using the light message projection, only falls back to other chats when the image is still retained, and only fetches full swipe payloads for chats that actually contain multi-swipe messages.
- **0.2.2** — Deleting images now also strips inline `<img>`/`<video>`/Markdown image references from chat message content and swipes (fixing images inserted by QuickGen and similar tools), in addition to detaching `extra.attachments` references.
- **0.2.1** — Added preview zoom (pinch-to-zoom on touch devices, mouse-wheel zoom and drag-pan on desktop, double-click, and zoom buttons). Deleting images now detaches their chat message attachments first so message-attached images are actually removed from messages and storage.
- **0.2.0** — Private fork. Added a "Current chat only" filter checkbox to the management view, remembered per account and grayed out when no chat is open; it pauses while no chat is active and applies automatically when one is.
- **0.1.9** — Added a single-image picker for QuickGen, with library-wide search, generated and non-generated filters, previews, and cancellation.

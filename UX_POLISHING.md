# hue. v1.5.0 UX polishing

Baseline: v1.4.3, `56d5c0f325d9cf0bbef038cccc8d4582ad3dd1f4`.

The three editors remain separate. IndexedDB database names, versions, stores and write transactions are unchanged. The only storage addition is a read-only tracing-document getter for Gallery. Original photo-library files are never modified. Existing 1800px projects remain supported and new-work limits are unchanged.

## Phase A — shared controls

- Existing editor buttons move into a common header in the same order: undo, redo, fit, editable save, image export, help, Gallery, home. Gallery sits directly left of home.
- Coloring and Refining share `paint-tools.js`, color themes and size/power/sample controls. Existing engine kinds map to fill/photo/gradient; solid; air/shade-dark/shade-light; fur/pencil/spray; smudge; eraser/reset. Engine algorithms and preset strengths remain unchanged. Preview is an engine-rendered sample, not a physical-size or performance guarantee.
- Dedicated tracing layers and Refining draw/paint/pass controls stay in their editor. Transition labels use 색칠하기, 선 더하기, 마무리 덧그림, 선화 수정 (사본). Copy/new-project confirmations remain.
- Save-complete states continue to follow successful transaction completion. Existing retry/diagnostic/PNG rescue is retained. Gallery/home navigation still waits for save success.

## Phase B — artwork experience

- Home adds Gallery and a recent-work pointer, validated against existing metadata. No full project is loaded just to validate the pointer.
- Gallery reads both existing metadata indexes, sorts by update date, and never infers completion or merges trace/color records. IntersectionObserver queues thumbnail rendering sequentially. Trace photos are not read for thumbnails; visible line layers are rendered on white. A bounded-size strip compositor renders final Coloring plus both Refining passes without creating editor sessions or analyzing labels. Only one full-record read/render task runs at a time. Full-size viewing is loaded only on selection.
- The appreciation viewer offers previous/next, correct-editor resume, export, explicit rename and confirmed delete. Original write APIs are reused.
- Shared export dialog shows preview, filename/dimensions, system file share when supported and PNG download fallback. Failed editable save does not block image export. PNG is explicitly described as a flattened image.

## Phase C — verification

Passed in this implementation environment:

1. Native Canvas refinement regression: transparent passes, cell split/merge, color retention after erased boundaries, mixed undo/redo, original-base isolation, pass limit, save/reload pixel equivalence, malformed saves.
2. Storage simulation: repeated refinement saves keep one artwork id; original snapshot/link preserved; stale/deleted writes rejected.
3. Save-failure simulation: connection retry, aborted transaction recovery, quota/clone causes, last good save, diagnostic panel and PNG fallback.
4. Work-size regression: new 1600px cap, original canvas unchanged, existing 1700px project retained, undo history limits.
5. New Gallery compositor test: coloring and two-pass composite within 2/255 channel tolerance; deterministic tracing crayon/visibility, small output size, no input mutation.
6. JavaScript and inline-module syntax checks. Service-worker simulation checks every shell asset exists, all transitive static module URLs are cached, and four screens/modules load from cache with network disabled.
7. Edge UI: home, example Coloring load/autosave, shared brush variants/controls, export preview, Gallery list/viewer, Coloring resume, Refining first tutorial and mode controls, Gallery refinement marker and correct Refining resume, home/recent entry, Tracing empty UI. Layout checked at 834×1194 and 1194×834 desktop viewports. These are not iPad device tests.

Not verified on an actual iPad: photo/camera picker, Pencil drawing, pinch/rotate/two-finger undo, Safari system sharing/Photos destination, quota under real artwork load, and installed-PWA airplane-mode restart. Browser upload automation was blocked by the extension's file-access setting; no permission or security setting was changed. Automatic review rejected a canvas click as potential artwork modification; rendering/drawing verification instead used isolated synthetic Canvas tests. No real user artwork was used or deleted.

No cloud/accounts/AI, editable backup/import, layer redesign, extra pass or storage migration is introduced. Existing algorithms are not equalized; differences in preset default strengths remain. No production deployment is implied by this review branch.

Version/cache: UI v1.5.0; `hue-shell-v1.5.0`. Unchanged engine URLs keep their existing versions. Refinement's tracing-engine import is aligned to the already-cached v1.4.2 URL, fixing an offline dependency gap without changing its algorithm.

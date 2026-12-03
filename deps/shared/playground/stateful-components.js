// Components whose preview applies live snippet state (deps/swc/playground/snippet-state.js)
// instead of rendering the authored fragment as-is.
//
// Two sides gate a dynamic import on this: the block (blocks/playground/playground.js),
// which needs the updater so the copied code matches what is rendered, and the SWC
// preview adapter (deps/swc/playground/swc-preview.js), which needs it to drive the
// live element. They keyed off separate hardcoded copies — one in slug form, one in tag
// form — so adding a component to either alone made the snippet diverge from the preview.
// The import stays dynamic on both sides: this list is a few strings, snippet-state.js
// is not, and only these components should ever download it.
export const STATEFUL_COMPONENTS = ['conversation-turn', 'response-status'];

export const STATEFUL_TAGS = STATEFUL_COMPONENTS.map((name) => `swc-${name}`);

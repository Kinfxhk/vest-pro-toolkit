// Must evaluate before any module that calls `instanceof Node` (dom-utils h()).
globalThis.Node = class Node {};

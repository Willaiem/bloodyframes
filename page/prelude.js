// The browser objects scripts see, built on the natives in __bf (page/web.blood).
// Node ids are numbers, -1 is none. Runs once, before any script of the page.
(function (G) {
  "use strict";
  const H = G.__bf;
  try { delete G.__bf; } catch (e) {}
  const W = []; // wrappers by node id
  const def = (o, k, get, set) => Object.defineProperty(o, k, { get, set, configurable: true, enumerable: false });
  const hide = (o, k, v) => Object.defineProperty(o, k, { value: v, writable: true, configurable: true, enumerable: false });
  const noted = new Set();
  const note = (what) => { if (!noted.has(what)) { noted.add(what); H.note(what); } };
  const missing = (where, what) => function () { note(where + "." + what); return undefined; };

  // ---------- events ----------
  class Event {
    constructor(type, init) {
      init = init || {};
      this.type = String(type); this.bubbles = !!init.bubbles; this.cancelable = !!init.cancelable; this.composed = !!init.composed;
      this.defaultPrevented = false; this.target = null; this.currentTarget = null; this.eventPhase = 0;
      this.timeStamp = H.now(); this.isTrusted = false; hide(this, "__stop", false);
    }
    preventDefault() { if (this.cancelable) this.defaultPrevented = true; }
    stopPropagation() { this.__stop = true; }
    stopImmediatePropagation() { this.__stop = true; hide(this, "__now", true); }
    composedPath() { const p = []; for (let n = this.target; n; n = n.parentNode || (n === G.document ? G : null)) p.push(n); return p; }
  }
  Event.NONE = 0; Event.CAPTURING_PHASE = 1; Event.AT_TARGET = 2; Event.BUBBLING_PHASE = 3;
  class CustomEvent extends Event { constructor(t, i) { super(t, i); this.detail = i && i.detail !== undefined ? i.detail : null; } }
  class EventTarget {
    addEventListener(type, fn, opts) {
      if (!fn) return;
      if (!Object.prototype.hasOwnProperty.call(this, "__ls")) hide(this, "__ls", {});
      const once = typeof opts === "object" && opts !== null && !!opts.once, capture = typeof opts === "boolean" ? opts : !!(opts && opts.capture);
      const l = this.__ls[type] || (this.__ls[type] = []);
      for (const x of l) if (x.fn === fn && x.capture === capture) return;
      l.push({ fn, once, capture });
    }
    removeEventListener(type, fn, opts) {
      const l = this.__ls && this.__ls[type]; if (!l) return;
      const capture = typeof opts === "boolean" ? opts : !!(opts && opts.capture);
      const i = l.findIndex((x) => x.fn === fn && x.capture === capture); if (i >= 0) l.splice(i, 1);
    }
    dispatchEvent(ev) {
      ev.target = this;
      const path = []; for (let n = this.parentNode; n; n = n.parentNode) path.push(n);
      if (this instanceof Node && this.isConnected) path.push(G);
      const fire = (node, phase) => {
        ev.currentTarget = node; ev.eventPhase = phase;
        const l = node.__ls && node.__ls[ev.type];
        if (l) for (const x of l.slice()) {
          if (phase === 1 && !x.capture || phase === 3 && x.capture) continue;
          if (x.once) node.removeEventListener(ev.type, x.fn, x.capture);
          try { typeof x.fn === "function" ? x.fn.call(node, ev) : x.fn.handleEvent(ev); } catch (e) { reportError(e); }
          if (ev.__now) break;
        }
        const h = node["on" + ev.type];
        if (phase !== 1 && typeof h === "function" && !ev.__now) { try { h.call(node, ev); } catch (e) { reportError(e); } }
      };
      for (let i = path.length - 1; i >= 0 && !ev.__stop; i--) fire(path[i], 1);
      if (!ev.__stop) fire(this, 2);
      if (ev.bubbles) for (let i = 0; i < path.length && !ev.__stop; i++) fire(path[i], 3);
      ev.currentTarget = null; ev.eventPhase = 0;
      return !ev.defaultPrevented;
    }
  }
  const reportError = (e) => { H.log(3, "Uncaught " + (e && e.stack ? e.stack : String(e))); };

  // ---------- nodes ----------
  class NodeList extends Array {
    item(i) { return this[i] === undefined ? null : this[i]; }
    static get [Symbol.species]() { return Array; }
  }
  const list = (ids) => { const l = new NodeList(); for (let i = 0; i < ids.length; i++) l.push(wrap(ids[i])); return l; };
  const kids = (n) => { const out = []; for (let c = H.first(n); c >= 0; c = H.next(c)) out.push(c); return out; };
  const nodeOf = (x) => { if (x === null || typeof x !== "object" || typeof x.__n !== "number") throw new TypeError("parameter is not of type 'Node'"); return x.__n; };
  const toNode = (x) => (x instanceof Node ? x : G.document.createTextNode(String(x)));
  const domError = (name, msg) => { const e = new Error(msg); e.name = name; return e; };

  class Node extends EventTarget {
    get nodeType() { return H.kind(this.__n); }
    get nodeName() { const k = H.kind(this.__n); return k === 1 ? this.tagName : k === 3 ? "#text" : k === 8 ? "#comment" : k === 9 ? "#document" : "#document-fragment"; }
    get parentNode() { return wrap(H.parent(this.__n)); }
    get parentElement() { const p = H.parent(this.__n); return p >= 0 && H.kind(p) === 1 ? wrap(p) : null; }
    get childNodes() { return list(kids(this.__n)); }
    get firstChild() { return wrap(H.first(this.__n)); }
    get lastChild() { return wrap(H.last(this.__n)); }
    get nextSibling() { return wrap(H.next(this.__n)); }
    get previousSibling() { return wrap(H.prev(this.__n)); }
    get ownerDocument() { return this.__n === 0 ? null : G.document; }
    get isConnected() { let n = this.__n; while (H.parent(n) >= 0) n = H.parent(n); return n === 0; }
    get textContent() { const k = H.kind(this.__n); return k === 9 ? null : H.textContent(this.__n); }
    set textContent(v) { if (H.kind(this.__n) !== 9) H.setTextContent(this.__n, v === null || v === undefined ? "" : String(v)); }
    get nodeValue() { const k = H.kind(this.__n); return k === 3 || k === 8 ? H.data(this.__n) : null; }
    set nodeValue(v) { const k = H.kind(this.__n); if (k === 3 || k === 8) H.setData(this.__n, String(v)); }
    hasChildNodes() { return H.first(this.__n) >= 0; }
    getRootNode() { let n = this.__n; while (H.parent(n) >= 0) n = H.parent(n); return wrap(n); }
    contains(o) { if (!o) return false; for (let n = nodeOf(o); n >= 0; n = H.parent(n)) if (n === this.__n) return true; return false; }
    isSameNode(o) { return o === this; }
    isEqualNode(o) { return !!o && o.nodeType === this.nodeType && (o.outerHTML !== undefined ? o.outerHTML === this.outerHTML : o.textContent === this.textContent); }
    compareDocumentPosition(o) {
      if (o === this) return 0;
      if (this.contains(o)) return 20; if (o.contains(this)) return 10;
      const order = H.order(this.__n, nodeOf(o)); return order < 0 ? 4 : 2;
    }
    appendChild(c) { return this.insertBefore(c, null); }
    insertBefore(c, ref) {
      const cn = nodeOf(c); if (ref && H.parent(ref.__n) !== this.__n) throw domError("NotFoundError", "The node before which the new node is to be inserted is not a child of this node.");
      for (let n = this.__n; n >= 0; n = H.parent(n)) if (n === cn) throw domError("HierarchyRequestError", "The new child element contains the parent.");
      H.insert(this.__n, cn, ref ? ref.__n : -1); return c;
    }
    removeChild(c) { if (H.parent(nodeOf(c)) !== this.__n) throw domError("NotFoundError", "The node to be removed is not a child of this node."); H.remove(c.__n); return c; }
    replaceChild(nw, old) { this.insertBefore(nw, old); return this.removeChild(old); }
    cloneNode(deep) { const n = H.clone(this.__n, !!deep); return wrap(n); }
    normalize() {}
  }
  Node.ELEMENT_NODE = 1; Node.TEXT_NODE = 3; Node.COMMENT_NODE = 8; Node.DOCUMENT_NODE = 9; Node.DOCUMENT_FRAGMENT_NODE = 11;
  Node.DOCUMENT_POSITION_PRECEDING = 2; Node.DOCUMENT_POSITION_FOLLOWING = 4; Node.DOCUMENT_POSITION_CONTAINS = 8; Node.DOCUMENT_POSITION_CONTAINED_BY = 16;

  const elementKids = (n) => kids(n).filter((c) => H.kind(c) === 1);
  // ParentNode and ChildNode mixins
  const parentNode = {
    get children() { return list(elementKids(this.__n)); },
    get firstElementChild() { const k = elementKids(this.__n); return k.length ? wrap(k[0]) : null; },
    get lastElementChild() { const k = elementKids(this.__n); return k.length ? wrap(k[k.length - 1]) : null; },
    get childElementCount() { return elementKids(this.__n).length; },
    append(...xs) { for (const x of xs) this.appendChild(toNode(x)); },
    prepend(...xs) { const f = this.firstChild; for (const x of xs) this.insertBefore(toNode(x), f); },
    replaceChildren(...xs) { for (const c of kids(this.__n)) H.remove(c); this.append(...xs); },
    querySelector(s) { const r = H.selectFirst(this.__n, String(s)); if (r === -2) throw domError("SyntaxError", "'" + s + "' is not a valid selector."); return wrap(r); },
    querySelectorAll(s) { const r = H.select(this.__n, String(s)); if (r === null) throw domError("SyntaxError", "'" + s + "' is not a valid selector."); return list(r); },
    getElementsByTagName(t) { return this.querySelectorAll(t === "*" ? "*" : String(t)); },
    getElementsByClassName(c) { const s = String(c).trim().split(/\s+/).filter(Boolean).map((x) => "." + CSS.escape(x)).join(""); return s ? this.querySelectorAll(s) : list([]); },
  };
  const childNode = {
    get nextElementSibling() { for (let n = H.next(this.__n); n >= 0; n = H.next(n)) if (H.kind(n) === 1) return wrap(n); return null; },
    get previousElementSibling() { for (let n = H.prev(this.__n); n >= 0; n = H.prev(n)) if (H.kind(n) === 1) return wrap(n); return null; },
    remove() { H.remove(this.__n); },
    before(...xs) { const p = this.parentNode; if (p) for (const x of xs) p.insertBefore(toNode(x), this); },
    after(...xs) { const p = this.parentNode; if (!p) return; const nx = this.nextSibling; for (const x of xs) p.insertBefore(toNode(x), nx); },
    replaceWith(...xs) { const p = this.parentNode; if (!p) return; const nx = this.nextSibling; H.remove(this.__n); for (const x of xs) p.insertBefore(toNode(x), nx); },
  };
  const mixin = (cls, m) => { for (const k of Object.getOwnPropertyNames(m)) Object.defineProperty(cls.prototype, k, Object.getOwnPropertyDescriptor(m, k)); };

  class CharacterData extends Node {
    get data() { return H.data(this.__n); } set data(v) { H.setData(this.__n, String(v)); }
    get length() { return H.data(this.__n).length; }
    appendData(s) { this.data += s; }
    substringData(o, c) { return this.data.substr(o, c); }
  }
  mixin(CharacterData, childNode);
  class Text extends CharacterData {
    get wholeText() { return this.data; }
    splitText(o) { const t = this.data; this.data = t.slice(0, o); const n = G.document.createTextNode(t.slice(o)); if (this.parentNode) this.parentNode.insertBefore(n, this.nextSibling); return n; }
  }
  class Comment extends CharacterData {}
  class DocumentFragment extends Node {
    getElementById(id) { return this.querySelector("#" + CSS.escape(String(id))); }
  }
  mixin(DocumentFragment, parentNode);

  // ---------- attributes, classList, dataset ----------
  class Attr { constructor(owner, name) { hide(this, "__o", owner); this.name = name; this.localName = name; this.namespaceURI = null; this.prefix = null; }
    get value() { return this.__o.getAttribute(this.name); } set value(v) { this.__o.setAttribute(this.name, v); }
    get ownerElement() { return this.__o; } get specified() { return true; } }
  class NamedNodeMap extends Array {
    getNamedItem(n) { return this.find((a) => a.name === String(n).toLowerCase()) || null; }
    item(i) { return this[i] || null; }
    static get [Symbol.species]() { return Array; }
  }
  class DOMTokenList {
    constructor(el, attr) { hide(this, "__e", el); hide(this, "__a", attr); }
    get __l() { const v = this.__e.getAttribute(this.__a); return v ? v.split(/[ \t\n\f\r]+/).filter(Boolean) : []; }
    __set(l) { this.__e.setAttribute(this.__a, l.join(" ")); }
    get length() { return this.__l.length; }
    get value() { return this.__e.getAttribute(this.__a) || ""; } set value(v) { this.__e.setAttribute(this.__a, v); }
    item(i) { const l = this.__l; return i < l.length ? l[i] : null; }
    contains(t) { return this.__l.includes(String(t)); }
    add(...ts) { const l = this.__l; let ch = false; for (const t of ts) if (!l.includes(String(t))) { l.push(String(t)); ch = true; } if (ch || !this.__e.hasAttribute(this.__a)) this.__set(l); }
    remove(...ts) { const l = this.__l, s = ts.map(String), r = l.filter((x) => !s.includes(x)); if (r.length !== l.length) this.__set(r); }
    toggle(t, force) { t = String(t); const has = this.contains(t); if (has && force !== true) { this.remove(t); return false; } if (!has && force !== false) { this.add(t); return true; } return has; }
    replace(a, b) { const l = this.__l, i = l.indexOf(String(a)); if (i < 0) return false; l[i] = String(b); this.__set([...new Set(l)]); return true; }
    supports() { return true; }
    forEach(f, t) { this.__l.forEach(f, t); }
    entries() { return this.__l.entries(); } keys() { return this.__l.keys(); } values() { return this.__l.values(); }
    [Symbol.iterator]() { return this.__l[Symbol.iterator](); }
    toString() { return this.value; }
  }
  const camel = (s) => s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
  const kebab = (s) => s.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());
  // dataset: a plain object kept in step with the data-* attributes. Without Proxy a new key is written back when it is next read or at the end of each step.
  const datasets = new Set();
  const syncDataset = (el) => {
    const d = el.__ds; if (!d) return;
    const seen = d.__seen;
    for (const k of Object.keys(d)) { const v = String(d[k]); if (seen[k] !== v) { H.setAttr(el.__n, "data-" + kebab(k), v); seen[k] = v; } }
    for (const k of Object.keys(seen)) if (!(k in d)) { H.removeAttr(el.__n, "data-" + kebab(k)); delete seen[k]; }
  };
  const syncAll = () => { for (const el of datasets) syncDataset(el); };

  // ---------- style ----------
  const PROPS = ("accent-color align-content align-items align-self alignment-baseline all animation animation-composition animation-delay animation-direction animation-duration animation-fill-mode animation-iteration-count animation-name animation-play-state animation-timing-function appearance aspect-ratio backdrop-filter backface-visibility background background-attachment background-blend-mode background-clip background-color background-image background-origin background-position background-position-x background-position-y background-repeat background-size baseline-shift block-size border border-block border-block-color border-block-end border-block-start border-block-style border-block-width border-bottom border-bottom-color border-bottom-left-radius border-bottom-right-radius border-bottom-style border-bottom-width border-collapse border-color border-end-end-radius border-end-start-radius border-image border-image-outset border-image-repeat border-image-slice border-image-source border-image-width border-inline border-inline-color border-inline-end border-inline-start border-inline-style border-inline-width border-left border-left-color border-left-style border-left-width border-radius border-right border-right-color border-right-style border-right-width border-spacing border-start-end-radius border-start-start-radius border-style border-top border-top-color border-top-left-radius border-top-right-radius border-top-style border-top-width border-width bottom box-decoration-break box-shadow box-sizing break-after break-before break-inside caption-side caret-color clear clip clip-path clip-rule color color-interpolation color-interpolation-filters color-scheme column-count column-fill column-gap column-rule column-rule-color column-rule-style column-rule-width column-span column-width columns contain container container-name container-type content content-visibility counter-increment counter-reset counter-set cursor cx cy d direction display dominant-baseline empty-cells fill fill-opacity fill-rule filter flex flex-basis flex-direction flex-flow flex-grow flex-shrink flex-wrap float flood-color flood-opacity font font-family font-feature-settings font-kerning font-optical-sizing font-palette font-size font-size-adjust font-stretch font-style font-synthesis font-variant font-variant-alternates font-variant-caps font-variant-east-asian font-variant-ligatures font-variant-numeric font-variant-position font-variation-settings font-weight gap grid grid-area grid-auto-columns grid-auto-flow grid-auto-rows grid-column grid-column-end grid-column-gap grid-column-start grid-gap grid-row grid-row-end grid-row-gap grid-row-start grid-template grid-template-areas grid-template-columns grid-template-rows height hyphens image-orientation image-rendering inline-size inset inset-block inset-block-end inset-block-start inset-inline inset-inline-end inset-inline-start isolation justify-content justify-items justify-self left letter-spacing lighting-color line-break line-clamp line-height list-style list-style-image list-style-position list-style-type margin margin-block margin-block-end margin-block-start margin-bottom margin-inline margin-inline-end margin-inline-start margin-left margin-right margin-top marker marker-end marker-mid marker-start mask mask-clip mask-composite mask-image mask-mode mask-origin mask-position mask-repeat mask-size mask-type max-block-size max-height max-inline-size max-width min-block-size min-height min-inline-size min-width mix-blend-mode object-fit object-position offset offset-anchor offset-distance offset-path offset-position offset-rotate opacity order orphans outline outline-color outline-offset outline-style outline-width overflow overflow-anchor overflow-clip-margin overflow-wrap overflow-x overflow-y overscroll-behavior padding padding-block padding-block-end padding-block-start padding-bottom padding-inline padding-inline-end padding-inline-start padding-left padding-right padding-top page-break-after page-break-before page-break-inside paint-order perspective perspective-origin place-content place-items place-self pointer-events position quotes r resize right rotate row-gap rx ry scale scroll-behavior scroll-margin scroll-padding scroll-snap-align scroll-snap-type shape-image-threshold shape-margin shape-outside shape-rendering speak stop-color stop-opacity stroke stroke-dasharray stroke-dashoffset stroke-linecap stroke-linejoin stroke-miterlimit stroke-opacity stroke-width tab-size table-layout text-align text-align-last text-anchor text-combine-upright text-decoration text-decoration-color text-decoration-line text-decoration-skip-ink text-decoration-style text-decoration-thickness text-emphasis text-indent text-orientation text-overflow text-rendering text-shadow text-size-adjust text-transform text-underline-offset text-underline-position text-wrap text-wrap-mode text-wrap-style top touch-action transform transform-box transform-origin transform-style transition transition-behavior transition-delay transition-duration transition-property transition-timing-function translate unicode-bidi user-select vector-effect vertical-align view-transition-name visibility white-space white-space-collapse widows width will-change word-break word-spacing word-wrap writing-mode x y z-index zoom -webkit-backface-visibility -webkit-box-orient -webkit-font-smoothing -webkit-line-clamp -webkit-mask -webkit-mask-image -webkit-text-fill-color -webkit-text-stroke -webkit-text-stroke-color -webkit-text-stroke-width -webkit-transform -webkit-user-select -webkit-background-clip").split(" ");
  class CSSStyleDeclaration {
    constructor(n, computed) { hide(this, "__n", n); hide(this, "__c", !!computed); }
    get cssText() { return this.__c ? "" : H.styleText(this.__n); }
    set cssText(v) { if (!this.__c) H.styleSetText(this.__n, String(v)); }
    get length() { return this.__c ? PROPS.length : H.styleLength(this.__n); }
    item(i) { return this.__c ? PROPS[i] || "" : H.styleItem(this.__n, i); }
    getPropertyValue(p) { p = String(p); if (!p.startsWith("--")) p = p.toLowerCase(); return this.__c ? H.computed(this.__n, p) : H.styleGet(this.__n, p); }
    getPropertyPriority(p) { return this.__c ? "" : H.stylePrio(this.__n, String(p).toLowerCase()); }
    setProperty(p, v, prio) {
      if (this.__c) throw domError("NoModificationAllowedError", "Failed to execute 'setProperty' on 'CSSStyleDeclaration': These styles are computed, and therefore read-only.");
      p = String(p); if (!p.startsWith("--")) p = p.toLowerCase();
      if (v === null || v === undefined || v === "") { H.styleRemove(this.__n, p); return; }
      H.styleSet(this.__n, p, String(v), prio ? String(prio) : "");
    }
    removeProperty(p) { if (this.__c) return ""; p = String(p).toLowerCase(); const old = H.styleGet(this.__n, p); H.styleRemove(this.__n, p); return old; }
    get cssFloat() { return this.getPropertyValue("float"); } set cssFloat(v) { this.setProperty("float", v); }
    get parentRule() { return null; }
    [Symbol.iterator]() { const a = []; for (let i = 0; i < this.length; i++) a.push(this.item(i)); return a[Symbol.iterator](); }
  }
  for (const p of PROPS) {
    const get = function () { return this.__c ? H.computed(this.__n, p) : H.styleGet(this.__n, p); };
    const set = function (v) {
      if (this.__c) return;
      if (v === null || v === undefined || v === "") H.styleRemove(this.__n, p);
      else H.styleSet(this.__n, p, typeof v === "string" ? v : String(v), "");
    };
    def(CSSStyleDeclaration.prototype, p, get, set);
    const c = camel(p.startsWith("-webkit-") ? "webkit" + p.slice(7) : p);
    if (c !== p) def(CSSStyleDeclaration.prototype, c, get, set);
    if (p.startsWith("-webkit-")) def(CSSStyleDeclaration.prototype, camel(p.slice(1)), get, set);
  }

  // ---------- elements ----------
  const HTML_NS = "http://www.w3.org/1999/xhtml", SVG_NS = "http://www.w3.org/2000/svg";
  class Element extends Node {
    get tagName() { const t = H.tag(this.__n); return H.ns(this.__n) === 1 ? t : t.toUpperCase(); }
    get localName() { return H.tag(this.__n); }
    get namespaceURI() { return H.ns(this.__n) === 1 ? SVG_NS : HTML_NS; }
    get prefix() { return null; }
    get id() { return this.getAttribute("id") || ""; } set id(v) { this.setAttribute("id", v); }
    get className() { return this.getAttribute("class") || ""; } set className(v) { this.setAttribute("class", v); }
    get classList() { return this.__cl || (hide(this, "__cl", new DOMTokenList(this, "class")), this.__cl); }
    get attributes() { const m = new NamedNodeMap(); for (const n of H.attrNames(this.__n)) m.push(new Attr(this, n)); return m; }
    getAttribute(n) { return H.attr(this.__n, String(n)); }
    getAttributeNS(ns, n) { return H.attr(this.__n, String(n)); }
    setAttribute(n, v) { n = String(n); if (!/^[^\s"'>\/=]+$/.test(n)) throw domError("InvalidCharacterError", "'" + n + "' is not a valid attribute name."); H.setAttr(this.__n, n, String(v)); if (this.__ds && n.toLowerCase().startsWith("data-")) this.__ds.__dirty = true; }
    setAttributeNS(ns, n, v) { this.setAttribute(String(n).replace(/^[a-z]+:/, ""), v); }
    removeAttribute(n) { H.removeAttr(this.__n, String(n)); }
    removeAttributeNS(ns, n) { this.removeAttribute(n); }
    hasAttribute(n) { return H.attr(this.__n, String(n)) !== null; }
    hasAttributeNS(ns, n) { return this.hasAttribute(n); }
    hasAttributes() { return H.attrNames(this.__n).length > 0; }
    getAttributeNames() { return H.attrNames(this.__n); }
    toggleAttribute(n, force) { const has = this.hasAttribute(n); if (has && force !== true) { this.removeAttribute(n); return false; } if (!has && force !== false) { this.setAttribute(n, ""); return true; } return has; }
    getAttributeNode(n) { return this.hasAttribute(n) ? new Attr(this, String(n).toLowerCase()) : null; }
    matches(s) { const r = H.matches(this.__n, String(s)); if (r === null) throw domError("SyntaxError", "'" + s + "' is not a valid selector."); return r; }
    webkitMatchesSelector(s) { return this.matches(s); }
    closest(s) { for (let n = this.__n; n >= 0 && H.kind(n) === 1; n = H.parent(n)) { const r = H.matches(n, String(s)); if (r === null) throw domError("SyntaxError", "'" + s + "' is not a valid selector."); if (r) return wrap(n); } return null; }
    get innerHTML() { return H.innerHTML(this.__n); } set innerHTML(v) { H.setInnerHTML(this.__n, v === null ? "" : String(v)); }
    get outerHTML() { return H.outerHTML(this.__n); }
    set outerHTML(v) { const p = this.parentNode; if (!p) return; H.insertHTML(this.__n, "beforebegin", String(v)); this.remove(); }
    insertAdjacentHTML(where, html) { H.insertHTML(this.__n, String(where).toLowerCase(), String(html)); }
    insertAdjacentElement(where, el) {
      where = String(where).toLowerCase();
      if (where === "beforebegin") this.before(el); else if (where === "afterbegin") this.prepend(el); else if (where === "beforeend") this.append(el); else if (where === "afterend") this.after(el);
      return el;
    }
    insertAdjacentText(where, t) { this.insertAdjacentElement(where, G.document.createTextNode(t)); }
    get style() { return this.__st || (hide(this, "__st", new CSSStyleDeclaration(this.__n, false)), this.__st); }
    set style(v) { this.style.cssText = v; }
    getBoundingClientRect() { const r = H.rect(this.__n); return new DOMRect(r[0], r[1], r[2], r[3]); }
    getClientRects() { const r = this.getBoundingClientRect(); return r.width || r.height || H.kind(this.__n) === 1 && H.computed(this.__n, "display") !== "none" ? [r] : []; }
    get clientWidth() { return H.client(this.__n)[0]; } get clientHeight() { return H.client(this.__n)[1]; }
    get clientLeft() { return H.client(this.__n)[2]; } get clientTop() { return H.client(this.__n)[3]; }
    get scrollWidth() { return H.scroll(this.__n)[0]; } get scrollHeight() { return H.scroll(this.__n)[1]; }
    get scrollLeft() { return 0; } set scrollLeft(v) { if (+v) note("Element.scrollLeft"); }
    get scrollTop() { return 0; } set scrollTop(v) { if (+v) note("Element.scrollTop"); }
    scrollTo() { note("Element.scrollTo"); } scrollBy() { note("Element.scrollBy"); } scrollIntoView() {}
    getAnimations() { return []; }
    animate() { note("Element.animate (Web Animations)"); return { finished: Promise.resolve(), cancel() {}, pause() {}, play() {}, finish() {}, currentTime: 0 }; }
    attachShadow() { note("Element.attachShadow"); throw domError("NotSupportedError", "attachShadow is not supported"); }
    get shadowRoot() { return null; }
    requestFullscreen() { return Promise.reject(domError("NotSupportedError", "no fullscreen")); }
    setPointerCapture() {} releasePointerCapture() {} hasPointerCapture() { return false; }
    get slot() { return ""; }
    getBBox() {
      const r = H.rect(this.__n); note("SVG getBBox (taken from the box on the page)");
      return { x: 0, y: 0, width: r[2], height: r[3] };
    }
    getCTM() { note("SVG getCTM"); return new DOMMatrix(); }
    getScreenCTM() { note("SVG getScreenCTM"); return new DOMMatrix(); }
    getTotalLength() { note("SVG getTotalLength"); return 0; }
    getPointAtLength() { note("SVG getPointAtLength"); return new DOMPoint(); }
  }
  mixin(Element, parentNode);
  mixin(Element, childNode);

  class HTMLElement extends Element {
    get hidden() { return this.hasAttribute("hidden"); } set hidden(v) { this.toggleAttribute("hidden", !!v); }
    get title() { return this.getAttribute("title") || ""; } set title(v) { this.setAttribute("title", v); }
    get lang() { return this.getAttribute("lang") || ""; } set lang(v) { this.setAttribute("lang", v); }
    get dir() { return this.getAttribute("dir") || ""; } set dir(v) { this.setAttribute("dir", v); }
    get tabIndex() { return +(this.getAttribute("tabindex") || -1); } set tabIndex(v) { this.setAttribute("tabindex", v); }
    get innerText() { return H.textContent(this.__n); } set innerText(v) { this.textContent = v; }
    get outerText() { return this.innerText; }
    get dataset() {
      let d = this.__ds;
      if (d && !d.__dirty) { syncDataset(this); }
      if (!d || d.__dirty) {
        if (d) syncDataset(this);
        d = {}; const seen = {};
        for (const n of H.attrNames(this.__n)) if (n.startsWith("data-")) { const k = camel(n.slice(5)); d[k] = seen[k] = H.attr(this.__n, n); }
        hide(d, "__seen", seen); hide(d, "__dirty", false); hide(this, "__ds", d); datasets.add(this);
      }
      return d;
    }
    get offsetParent() { const r = H.offset(this.__n); return wrap(r[4]); }
    get offsetLeft() { return H.offset(this.__n)[0]; } get offsetTop() { return H.offset(this.__n)[1]; }
    get offsetWidth() { return H.offset(this.__n)[2]; } get offsetHeight() { return H.offset(this.__n)[3]; }
    focus() {} blur() {} click() { this.dispatchEvent(new Event("click", { bubbles: true, cancelable: true })); }
    get isContentEditable() { return false; }
  }
  for (const ev of ["load", "error", "click", "input", "change", "resize", "scroll", "transitionend", "animationend"]) {
    // on<event> handlers are plain properties, read by dispatchEvent
    if (!(("on" + ev) in HTMLElement.prototype)) hide(HTMLElement.prototype, "on" + ev, null);
  }
  class SVGElement extends Element {
    get dataset() { return Object.getOwnPropertyDescriptor(HTMLElement.prototype, "dataset").get.call(this); }
    get ownerSVGElement() { for (let p = this.parentElement; p; p = p.parentElement) if (p.localName === "svg") return p; return null; }
    get className() { const v = this.getAttribute("class") || ""; return { baseVal: v, animVal: v }; }
    set className(v) { this.setAttribute("class", v); }
  }
  class SVGGraphicsElement extends SVGElement {}
  class SVGSVGElement extends SVGGraphicsElement {
    createSVGMatrix() { return new DOMMatrix(); } createSVGPoint() { return new DOMPoint(); }
    get viewBox() { note("SVGSVGElement.viewBox"); return { baseVal: null }; }
  }
  class SVGPathElement extends SVGGraphicsElement {}

  class HTMLCanvasElement extends HTMLElement {
    get width() { const v = parseInt(this.getAttribute("width"), 10); return v >= 0 ? v : 300; }
    set width(v) { this.setAttribute("width", String(Math.max(0, v | 0))); }
    get height() { const v = parseInt(this.getAttribute("height"), 10); return v >= 0 ? v : 150; }
    set height(v) { this.setAttribute("height", String(Math.max(0, v | 0))); }
    getContext(type, opts) {
      if (type !== "2d") { note("canvas getContext('" + type + "')"); return null; }
      if (!this.__ctx) { const c = H.context(this.__n, !!(opts && opts.alpha === false)); hide(c, "canvas", this); hide(this, "__ctx", c); }
      return this.__ctx;
    }
    toDataURL() { note("canvas toDataURL"); return "data:,"; }
    toBlob(cb) { note("canvas toBlob"); if (cb) setTimeout(() => cb(null)); }
    captureStream() { note("canvas captureStream"); return null; }
    transferControlToOffscreen() { note("OffscreenCanvas"); throw domError("NotSupportedError", "no OffscreenCanvas"); }
  }
  class HTMLImageElement extends HTMLElement {
    get src() { return this.getAttribute("src") || ""; }
    set src(v) { this.setAttribute("src", String(v)); }
    get currentSrc() { return this.src; }
    get srcset() { return this.getAttribute("srcset") || ""; } set srcset(v) { this.setAttribute("srcset", v); }
    get alt() { return this.getAttribute("alt") || ""; } set alt(v) { this.setAttribute("alt", v); }
    get naturalWidth() { return H.picture(this.__n)[0]; } get naturalHeight() { return H.picture(this.__n)[1]; }
    get width() { const a = this.getAttribute("width"); return a !== null ? +a : H.offset(this.__n)[2] || this.naturalWidth; }
    set width(v) { this.setAttribute("width", v); }
    get height() { const a = this.getAttribute("height"); return a !== null ? +a : H.offset(this.__n)[3] || this.naturalHeight; }
    set height(v) { this.setAttribute("height", v); }
    get complete() { return H.picture(this.__n)[2] !== 1; }
    get loading() { return this.getAttribute("loading") || "auto"; } set loading(v) { this.setAttribute("loading", v); }
    get decoding() { return this.getAttribute("decoding") || "auto"; } set decoding(v) { this.setAttribute("decoding", v); }
    get crossOrigin() { return this.getAttribute("crossorigin"); } set crossOrigin(v) { this.setAttribute("crossorigin", v); }
    decode() {
      const p = H.picture(this.__n);
      const bad = () => domError("EncodingError", "The source image cannot be decoded.");
      if (p[2] === 2) return Promise.reject(bad());
      if (p[2] === 0) return Promise.resolve();
      return new Promise((ok, no) => {
        const on = () => { this.removeEventListener("error", off); ok(); };
        const off = () => { this.removeEventListener("load", on); no(bad()); };
        this.addEventListener("load", on, { once: true }); this.addEventListener("error", off, { once: true });
      });
    }
  }
  class HTMLMediaElement extends HTMLElement {
    get src() { return this.getAttribute("src") || ""; } set src(v) { this.setAttribute("src", v); }
    get currentSrc() { return this.src; }
    get currentTime() { return this.__t || 0; } set currentTime(v) { hide(this, "__t", +v || 0); }
    get duration() { const d = H.mediaDuration(this.__n); return d >= 0 ? d : NaN; }
    get paused() { return this.__playing !== true; }
    get ended() { return false; } get seeking() { return false; }
    get readyState() { return 4; } get networkState() { return 1; }
    get volume() { return this.__v === undefined ? 1 : this.__v; } set volume(v) { hide(this, "__v", +v); }
    get muted() { return this.__m === undefined ? this.hasAttribute("muted") : this.__m; } set muted(v) { hide(this, "__m", !!v); }
    get loop() { return this.hasAttribute("loop"); } set loop(v) { this.toggleAttribute("loop", !!v); }
    get playbackRate() { return this.__r || 1; } set playbackRate(v) { hide(this, "__r", +v); }
    get preload() { return this.getAttribute("preload") || "auto"; } set preload(v) { this.setAttribute("preload", v); }
    get buffered() { return { length: 0, start() { return 0; }, end() { return 0; } }; }
    get played() { return { length: 0 }; }
    play() { hide(this, "__playing", true); return Promise.resolve(); }
    pause() { hide(this, "__playing", false); }
    load() {} canPlayType() { return "probably"; }
  }
  class HTMLAudioElement extends HTMLMediaElement {}
  class HTMLVideoElement extends HTMLMediaElement {
    get videoWidth() { return H.picture(this.__n)[0]; } get videoHeight() { return H.picture(this.__n)[1]; }
    get poster() { return this.getAttribute("poster") || ""; }
  }
  class HTMLTemplateElement extends HTMLElement {
    get content() {
      if (!this.__content) { const f = G.document.createDocumentFragment(); for (const c of kids(this.__n)) f.appendChild(wrap(H.clone(c, true))); hide(this, "__content", f); }
      return this.__content;
    }
  }
  class HTMLScriptElement extends HTMLElement {
    get src() { return this.getAttribute("src") || ""; } set src(v) { this.setAttribute("src", v); note("script elements added by a script"); }
    get text() { return this.textContent; } set text(v) { this.textContent = v; }
    get type() { return this.getAttribute("type") || ""; } set type(v) { this.setAttribute("type", v); }
  }
  class HTMLStyleElement extends HTMLElement { get sheet() { note("CSSStyleSheet objects"); return null; } }
  class HTMLLinkElement extends HTMLElement { get href() { return this.getAttribute("href") || ""; } set href(v) { this.setAttribute("href", v); } get rel() { return this.getAttribute("rel") || ""; } set rel(v) { this.setAttribute("rel", v); } }
  class HTMLAnchorElement extends HTMLElement { get href() { return this.getAttribute("href") || ""; } set href(v) { this.setAttribute("href", v); } }
  class HTMLInputElement extends HTMLElement { get value() { return this.getAttribute("value") || ""; } set value(v) { this.setAttribute("value", v); } }
  class HTMLIFrameElement extends HTMLElement { get contentWindow() { note("iframe"); return null; } }
  const simple = {};
  for (const n of ["Div", "Span", "Paragraph", "Heading", "Body", "Head", "Html", "UList", "OList", "LI", "Table", "TableRow", "TableCell", "Button", "Label", "Pre", "Unknown", "Meta", "Title", "BR", "HR", "Picture", "Source", "Font"]) simple[n] = class extends HTMLElement {};
  const TAGS = {
    div: simple.Div, span: simple.Span, p: simple.Paragraph, h1: simple.Heading, h2: simple.Heading, h3: simple.Heading, h4: simple.Heading, h5: simple.Heading, h6: simple.Heading,
    body: simple.Body, head: simple.Head, html: simple.Html, ul: simple.UList, ol: simple.OList, li: simple.LI, table: simple.Table, tr: simple.TableRow, td: simple.TableCell, th: simple.TableCell,
    button: simple.Button, label: simple.Label, pre: simple.Pre, meta: simple.Meta, title: simple.Title, br: simple.BR, hr: simple.HR, picture: simple.Picture, source: simple.Source,
    canvas: HTMLCanvasElement, img: HTMLImageElement, audio: HTMLAudioElement, video: HTMLVideoElement, template: HTMLTemplateElement, script: HTMLScriptElement,
    style: HTMLStyleElement, link: HTMLLinkElement, a: HTMLAnchorElement, input: HTMLInputElement, iframe: HTMLIFrameElement,
  };
  const make = (n) => {
    const k = H.kind(n); let o;
    if (k === 1) {
      const t = H.tag(n);
      if (H.ns(n) === 1) o = Object.create((t === "svg" ? SVGSVGElement : t === "path" ? SVGPathElement : SVGGraphicsElement).prototype);
      else o = Object.create((TAGS[t] || HTMLElement).prototype);
    } else if (k === 3) o = Object.create(Text.prototype);
    else if (k === 8) o = Object.create(Comment.prototype);
    else if (k === 9) o = Object.create(Document.prototype);
    else o = Object.create(DocumentFragment.prototype);
    hide(o, "__n", n); H.tagNode(o, n); return o;
  };
  const wrap = (n) => (n < 0 || n === undefined || n === null ? null : W[n] || (W[n] = make(n)));

  // ---------- Range ----------
  class Range {
    constructor() { this.startContainer = G.document; this.startOffset = 0; this.endContainer = G.document; this.endOffset = 0; }
    get collapsed() { return this.startContainer === this.endContainer && this.startOffset === this.endOffset; }
    get commonAncestorContainer() { let a = this.startContainer; while (a && !a.contains(this.endContainer)) a = a.parentNode; return a; }
    setStart(n, o) { this.startContainer = n; this.startOffset = o; } setEnd(n, o) { this.endContainer = n; this.endOffset = o; }
    setStartBefore(n) { const p = n.parentNode; this.setStart(p, kids(p.__n).indexOf(n.__n)); } setStartAfter(n) { const p = n.parentNode; this.setStart(p, kids(p.__n).indexOf(n.__n) + 1); }
    setEndBefore(n) { const p = n.parentNode; this.setEnd(p, kids(p.__n).indexOf(n.__n)); } setEndAfter(n) { const p = n.parentNode; this.setEnd(p, kids(p.__n).indexOf(n.__n) + 1); }
    selectNode(n) { this.setStartBefore(n); this.setEndAfter(n); }
    selectNodeContents(n) { this.setStart(n, 0); this.setEnd(n, n.nodeType === 3 || n.nodeType === 8 ? n.data.length : kids(n.__n).length); }
    collapse(toStart) { if (toStart) { this.endContainer = this.startContainer; this.endOffset = this.startOffset; } else { this.startContainer = this.endContainer; this.startOffset = this.endOffset; } }
    cloneRange() { const r = new Range(); r.setStart(this.startContainer, this.startOffset); r.setEnd(this.endContainer, this.endOffset); return r; }
    detach() {}
    getClientRects() {
      const out = [];
      const a = this.startContainer, b = this.endContainer;
      if (a === b && a.nodeType === 3) { const q = H.textRects(a.__n, this.startOffset > 0 || this.endOffset < a.data.length); for (let i = 0; i < q.length; i += 4) out.push(new DOMRect(q[i], q[i + 1], q[i + 2], q[i + 3])); return out; }
      if (a === b && this.endOffset - this.startOffset >= 1) {
        const ks = kids(a.__n).slice(this.startOffset, this.endOffset);
        for (const k of ks) { if (H.kind(k) === 3) { const q = H.textRects(k, false); for (let i = 0; i < q.length; i += 4) out.push(new DOMRect(q[i], q[i + 1], q[i + 2], q[i + 3])); } else if (H.kind(k) === 1) out.push(wrap(k).getBoundingClientRect()); }
        return out;
      }
      note("Range.getClientRects across nodes");
      return out;
    }
    getBoundingClientRect() {
      const rs = this.getClientRects(); if (!rs.length) return new DOMRect();
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const r of rs) { x0 = Math.min(x0, r.left); y0 = Math.min(y0, r.top); x1 = Math.max(x1, r.right); y1 = Math.max(y1, r.bottom); }
      return new DOMRect(x0, y0, x1 - x0, y1 - y0);
    }
    toString() { const a = this.startContainer; return a === this.endContainer && a.nodeType === 3 ? a.data.slice(this.startOffset, this.endOffset) : a.textContent; }
  }

  // ---------- geometry ----------
  class DOMRectReadOnly {
    constructor(x = 0, y = 0, w = 0, h = 0) { this.x = +x; this.y = +y; this.width = +w; this.height = +h; }
    get left() { return Math.min(this.x, this.x + this.width); } get right() { return Math.max(this.x, this.x + this.width); }
    get top() { return Math.min(this.y, this.y + this.height); } get bottom() { return Math.max(this.y, this.y + this.height); }
    toJSON() { return { x: this.x, y: this.y, width: this.width, height: this.height, top: this.top, right: this.right, bottom: this.bottom, left: this.left }; }
    static fromRect(r) { r = r || {}; return new this(r.x, r.y, r.width, r.height); }
  }
  class DOMRect extends DOMRectReadOnly {}
  class DOMPoint {
    constructor(x = 0, y = 0, z = 0, w = 1) { this.x = +x; this.y = +y; this.z = +z; this.w = +w; }
    matrixTransform(m) { return new DOMPoint(m.a * this.x + m.c * this.y + m.e, m.b * this.x + m.d * this.y + m.f, this.z, this.w); }
    static fromPoint(p) { p = p || {}; return new DOMPoint(p.x, p.y, p.z, p.w); }
  }
  class DOMMatrix {
    constructor(init) {
      let v = [1, 0, 0, 1, 0, 0];
      if (typeof init === "string") { const r = H.matrix(init); if (r === null) throw new SyntaxError("Failed to construct 'DOMMatrix': '" + init + "' is not a flat transform"); v = r; }
      else if (Array.isArray(init) || (init && typeof init.length === "number")) { if (init.length === 6) v = Array.from(init, Number); else if (init.length === 16) { v = [init[0], init[1], init[4], init[5], init[12], init[13]]; if (init[2] || init[3] || init[6] || init[7] || init[8] || init[9] || init[11] || init[14] || init[10] !== 1 || init[15] !== 1) note("DOMMatrix in 3D"); } }
      [this.a, this.b, this.c, this.d, this.e, this.f] = v;
    }
    get m11() { return this.a; } set m11(v) { this.a = v; } get m12() { return this.b; } set m12(v) { this.b = v; }
    get m21() { return this.c; } set m21(v) { this.c = v; } get m22() { return this.d; } set m22(v) { this.d = v; }
    get m41() { return this.e; } set m41(v) { this.e = v; } get m42() { return this.f; } set m42(v) { this.f = v; }
    get m13() { return 0; } get m14() { return 0; } get m23() { return 0; } get m24() { return 0; } get m31() { return 0; } get m32() { return 0; }
    get m33() { return 1; } get m34() { return 0; } get m43() { return 0; } get m44() { return 1; }
    get is2D() { return true; } get isIdentity() { return this.a === 1 && this.b === 0 && this.c === 0 && this.d === 1 && this.e === 0 && this.f === 0; }
    multiplySelf(o) { o = o instanceof DOMMatrix ? o : new DOMMatrix(o); const { a, b, c, d, e, f } = this;
      this.a = a * o.a + c * o.b; this.b = b * o.a + d * o.b; this.c = a * o.c + c * o.d; this.d = b * o.c + d * o.d; this.e = a * o.e + c * o.f + e; this.f = b * o.e + d * o.f + f; return this; }
    preMultiplySelf(o) { const m = new DOMMatrix(o instanceof DOMMatrix ? [o.a, o.b, o.c, o.d, o.e, o.f] : o).multiplySelf(this); [this.a, this.b, this.c, this.d, this.e, this.f] = [m.a, m.b, m.c, m.d, m.e, m.f]; return this; }
    multiply(o) { return new DOMMatrix([this.a, this.b, this.c, this.d, this.e, this.f]).multiplySelf(o); }
    translateSelf(x = 0, y = 0) { return this.multiplySelf(new DOMMatrix([1, 0, 0, 1, x, y])); }
    translate(x, y) { return this.multiply(new DOMMatrix([1, 0, 0, 1, x || 0, y || 0])); }
    scaleSelf(x = 1, y = x) { return this.multiplySelf(new DOMMatrix([x, 0, 0, y, 0, 0])); }
    scale(x = 1, y = x) { return this.multiply(new DOMMatrix([x, 0, 0, y, 0, 0])); }
    rotateSelf(deg = 0) { const r = deg * Math.PI / 180, c = Math.cos(r), s = Math.sin(r); return this.multiplySelf(new DOMMatrix([c, s, -s, c, 0, 0])); }
    rotate(deg = 0) { return new DOMMatrix([this.a, this.b, this.c, this.d, this.e, this.f]).rotateSelf(deg); }
    skewXSelf(deg = 0) { return this.multiplySelf(new DOMMatrix([1, 0, Math.tan(deg * Math.PI / 180), 1, 0, 0])); }
    skewYSelf(deg = 0) { return this.multiplySelf(new DOMMatrix([1, Math.tan(deg * Math.PI / 180), 0, 1, 0, 0])); }
    invertSelf() { const { a, b, c, d, e, f } = this, k = a * d - b * c; if (!k) { this.a = this.b = this.c = this.d = this.e = this.f = NaN; return this; }
      this.a = d / k; this.b = -b / k; this.c = -c / k; this.d = a / k; this.e = (c * f - d * e) / k; this.f = (b * e - a * f) / k; return this; }
    inverse() { return new DOMMatrix([this.a, this.b, this.c, this.d, this.e, this.f]).invertSelf(); }
    transformPoint(p) { p = p || {}; const x = p.x || 0, y = p.y || 0; return new DOMPoint(this.a * x + this.c * y + this.e, this.b * x + this.d * y + this.f, p.z || 0, p.w === undefined ? 1 : p.w); }
    toFloat64Array() { return new Float64Array([this.a, this.b, 0, 0, this.c, this.d, 0, 0, 0, 0, 1, 0, this.e, this.f, 0, 1]); }
    toString() { return "matrix(" + [this.a, this.b, this.c, this.d, this.e, this.f].join(", ") + ")"; }
    static fromMatrix(m) { m = m || {}; return new DOMMatrix([m.a ?? m.m11 ?? 1, m.b ?? m.m12 ?? 0, m.c ?? m.m21 ?? 0, m.d ?? m.m22 ?? 1, m.e ?? m.m41 ?? 0, m.f ?? m.m42 ?? 0]); }
  }

  // ---------- document ----------
  class Document extends Node {
    get documentElement() { const k = elementKids(0); return k.length ? wrap(k[0]) : null; }
    get head() { return this.querySelector("head"); }
    get body() { return this.querySelector("body"); }
    get title() { const t = this.querySelector("title"); return t ? t.textContent.trim() : ""; } set title(v) { const t = this.querySelector("title"); if (t) t.textContent = v; }
    get defaultView() { return G; }
    get readyState() { return state.ready; }
    get visibilityState() { return "visible"; } get hidden() { return false; }
    get URL() { return location.href; } get documentURI() { return location.href; } get baseURI() { return location.href; }
    get characterSet() { return "UTF-8"; } get compatMode() { return "CSS1Compat"; } get contentType() { return "text/html"; }
    get cookie() { return ""; } set cookie(v) {}
    get referrer() { return ""; } get domain() { return location.hostname; }
    get activeElement() { return this.body; }
    get currentScript() { return state.script; }
    get fonts() { return fonts; }
    get styleSheets() { note("document.styleSheets"); return []; }
    get scrollingElement() { return this.documentElement; }
    get implementation() { return { createHTMLDocument() { note("document.implementation.createHTMLDocument"); return G.document; }, hasFeature() { return true; } }; }
    getElementById(id) { return wrap(H.byId(String(id))); }
    createElement(t) { t = String(t); if (!/^[A-Za-z][^\s\/>]*$/.test(t)) throw domError("InvalidCharacterError", "'" + t + "' is not a valid tag name."); return wrap(H.create(t.toLowerCase(), 0)); }
    createElementNS(ns, t) { t = String(t).replace(/^[a-z]+:/i, ""); return wrap(H.create(ns === SVG_NS ? t : t.toLowerCase(), ns === SVG_NS ? 1 : 0)); }
    createTextNode(s) { return wrap(H.text(String(s))); }
    createComment(s) { return wrap(H.comment(String(s))); }
    createDocumentFragment() { return wrap(H.fragment()); }
    createRange() { return new Range(); }
    createEvent(k) { const e = new (k === "CustomEvent" ? CustomEvent : Event)(""); e.initEvent = function (t, b, c) { this.type = t; this.bubbles = !!b; this.cancelable = !!c; }; e.initCustomEvent = function (t, b, c, d) { this.initEvent(t, b, c); this.detail = d; }; return e; }
    createTreeWalker(root, what, filter) {
      note("document.createTreeWalker");
      const all = []; const walk = (n) => { for (const c of kids(n)) { all.push(c); walk(c); } }; walk(root.__n);
      let i = -1; return { root, currentNode: root, nextNode() { i++; while (i < all.length && what !== undefined && what !== 0xffffffff && !(what & (1 << (H.kind(all[i]) - 1)))) i++; if (i >= all.length) return null; return (this.currentNode = wrap(all[i])); } };
    }
    importNode(n, deep) { return n.cloneNode(deep); }
    adoptNode(n) { if (n.parentNode) n.remove(); return n; }
    hasFocus() { return true; }
    elementFromPoint() { note("document.elementFromPoint"); return null; }
    elementsFromPoint() { note("document.elementsFromPoint"); return []; }
    getSelection() { return G.getSelection(); }
    getElementsByName(n) { return this.querySelectorAll("[name=\"" + String(n).replace(/"/g, '\\"') + "\"]"); }
    write() { note("document.write"); } writeln() { note("document.write"); } open() { note("document.open"); } close() {}
    execCommand() { return false; }
  }
  mixin(Document, parentNode);
  const state = { ready: "loading", script: null };

  // ---------- fonts ----------
  class FontFace {
    constructor(family, source, desc) {
      desc = desc || {};
      this.family = String(family).replace(/^["']|["']$/g, ""); this.style = desc.style || "normal"; this.weight = String(desc.weight || "normal");
      this.stretch = desc.stretch || "normal"; this.unicodeRange = desc.unicodeRange || "U+0-10FFFF"; this.display = desc.display || "auto"; this.featureSettings = "normal";
      hide(this, "__src", source); this.status = "unloaded";
      this.loaded = new Promise((ok, no) => { hide(this, "__ok", ok); hide(this, "__no", no); });
      this.loaded.catch(() => {});
    }
    load() {
      if (this.status !== "unloaded") return this.loaded;
      this.status = "loading";
      const s = this.__src;
      const done = (ok) => { if (ok) { this.status = "loaded"; this.__ok(this); } else { this.status = "error"; this.__no(domError("NetworkError", "A network error occurred.")); } };
      if (typeof s !== "string") { note("FontFace from binary data"); done(false); return this.loaded; }
      const m = /url\(\s*(['"]?)([^'")]*)\1\s*\)/.exec(s);
      pend.set(H.fontFace(this.family, m ? m[2] : s, this.weight, this.style), (ok) => done(ok));
      return this.loaded;
    }
  }
  const fontList = new Set();
  const fonts = new EventTarget();
  def(fonts, "status", () => "loaded");
  def(fonts, "ready", () => Promise.resolve(fonts));
  def(fonts, "size", () => fontList.size);
  Object.assign(fonts, {
    load(spec, text) { return Promise.resolve(H.fontCheck(String(spec)) ? [] : []); },
    check(spec) { return H.fontCheck(String(spec)); },
    add(f) { fontList.add(f); if (f.status === "unloaded") f.load(); return fonts; },
    delete(f) { return fontList.delete(f); },
    has(f) { return fontList.has(f); },
    clear() { fontList.clear(); },
    forEach(cb, t) { fontList.forEach((f) => cb.call(t, f, f, fonts)); },
    values() { return fontList.values(); }, keys() { return fontList.values(); }, entries() { return fontList.entries(); },
    [Symbol.iterator]() { return fontList.values(); },
    onloadingdone: null, onloading: null, onloadingerror: null,
  });

  // ---------- files ----------
  // Natives never wait for a file: they queue a request, and the host answers between tasks.
  const pend = new Map();

  // ---------- timers and the clock ----------
  // The host owns the clock (ms). Tasks are run by __bfLoop.step, one at a time, so the host can run microtasks in between.
  let nextId = 1;
  const tasks = []; // {id, at, fn, args, every, seq}
  let seq = 0;
  const addTask = (fn, ms, args, every) => {
    if (typeof fn !== "function") { if (typeof fn === "string") note("setTimeout with a string"); return 0; }
    const id = nextId++; const d = Math.max(0, +ms || 0);
    tasks.push({ id, at: H.now() + d, fn, args, every: every ? Math.max(d, 1) : 0, seq: seq++ }); return id;
  };
  const clearTask = (id) => { const i = tasks.findIndex((t) => t.id === id); if (i >= 0) tasks.splice(i, 1); };
  let rafs = [];
  const loop = {
    // runs the first task due by `until` (ms); false when none is
    step(until) {
      let best = -1;
      for (let i = 0; i < tasks.length; i++) { const t = tasks[i]; if (t.at <= until && (best < 0 || t.at < tasks[best].at || t.at === tasks[best].at && t.seq < tasks[best].seq)) best = i; }
      if (best < 0) return false;
      const t = tasks[best];
      if (t.at > H.now()) H.setNow(t.at);
      if (t.every) { t.at += t.every; t.seq = seq++; } else tasks.splice(best, 1);
      try { t.fn.apply(G, t.args || []); } catch (e) { reportError(e); }
      return true;
    },
    // when the next task is due, or -1
    next() { let m = -1; for (const t of tasks) if (m < 0 || t.at < m) m = t.at; return m; },
    frame(ms) {
      const l = rafs; rafs = [];
      for (const r of l) if (!r.cancelled) { try { r.fn.call(G, ms); } catch (e) { reportError(e); } }
      syncAll();
      return l.length;
    },
    sync: syncAll,
    pending() { return tasks.length + rafs.length; },
    loaded() {
      state.ready = "interactive"; G.document.dispatchEvent(new Event("readystatechange")); G.document.dispatchEvent(new Event("DOMContentLoaded", { bubbles: true }));
      state.ready = "complete"; G.document.dispatchEvent(new Event("readystatechange")); G.dispatchEvent(new Event("load"));
      syncAll();
    },
    setScript(n) { state.script = n < 0 ? null : wrap(n); },
    // a request finished
    answer(id, ok, text) { const f = pend.get(id); if (!f) return; pend.delete(id); try { f(ok, text); } catch (e) { reportError(e); } },
    waiting() { return pend.size; },
    // a picture finished (or failed) loading: fires its load or error event as a task
    picture(n, ok) { addTask(() => { const el = wrap(n); el.dispatchEvent(new Event(ok ? "load" : "error")); }, 0, [], false); },
    wrap,
    scope,
  };
  hide(G, "__bfLoop", loop);

  // ---------- HyperFrames scoping of composition scripts ----------
  function scope(compId, rootId) {
    const sel = '[data-composition-id="' + String(compId).replace(/"/g, '\\"') + '"]';
    const doc = G.document;
    let root = null;
    const findRoot = () => root || (root = doc.querySelector(sel));
    const contains = (n) => { const r = findRoot(); return !r || n === r || r.contains(n); };
    const norm = (s) => {
      if (typeof s !== "string") return s;
      let out = s.split(sel).join(sel);
      if (rootId) out = out.replace(new RegExp("#" + rootId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?![\\w-])", "g"), '[data-hf-authored-id="' + rootId + '"]');
      return out;
    };
    const all = (s) => { const r = findRoot(); if (!r || typeof s !== "string") return doc.querySelectorAll(s); return doc.querySelectorAll(norm(s)).filter(contains); };
    const one = (s) => all(s)[0] || null;
    const byId = (id) => {
      const f = doc.getElementById(id); if (f && contains(f)) return f;
      const r = findRoot(); if (!r) return f;
      id = String(id);
      if (rootId === id && r.getAttribute("data-hf-authored-id") === id) return r;
      if (r.id === id) return r;
      return r.querySelector('[data-hf-authored-id="' + id.replace(/"/g, '\\"') + '"]') || r.querySelector('[id="' + id.replace(/"/g, '\\"') + '"]');
    };
    const sdoc = Object.create(doc);
    hide(sdoc, "querySelector", one); hide(sdoc, "querySelectorAll", all); hide(sdoc, "getElementById", byId);
    const base = G.gsap;
    let sgsap = base;
    if (base) {
      const resolve = (t) => {
        if (typeof t !== "string" && !Array.isArray(t)) return t;
        let r = typeof t === "string" ? all(t) : t.reduce((a, x) => (typeof x === "string" ? a.concat(Array.from(all(x))) : (a.push(x), a)), []);
        if (!r.length) { const o = String(t); r = []; r.toString = () => o; }
        return r;
      };
      const scopeTl = (tl) => {
        if (!tl || tl.__hfScoped) return tl;
        for (const m of ["to", "from", "fromTo", "set"]) { const f = tl[m]; if (typeof f === "function") hide(tl, m, function (t, ...rest) { return f.call(tl, resolve(t), ...rest); }); }
        hide(tl, "__hfScoped", true); return tl;
      };
      sgsap = Object.create(base);
      hide(sgsap, "timeline", function () { return scopeTl(base.timeline.apply(base, arguments)); });
      for (const m of ["to", "from", "fromTo", "set"]) hide(sgsap, m, function (t, ...rest) { return base[m].call(base, resolve(t), ...rest); });
      if (base.utils) {
        const u = Object.create(base.utils);
        hide(u, "toArray", function (t, ...rest) { return base.utils.toArray(resolve(t), ...rest); });
        hide(u, "selector", function (b) { const el = typeof b === "string" ? one(b) : b; const r = el || findRoot(); return (s) => (!r || typeof s !== "string" ? [] : doc.querySelectorAll(norm(s)).filter((n) => n === r || r.contains(n))); });
        hide(sgsap, "utils", u);
      }
    }
    const shf = Object.create(G.__hyperframes || {});
    hide(shf, "getVariables", () => JSON.parse(H.variables(String(compId))));
    return [sdoc, sgsap, G, shf];
  }

  // ---------- window ----------
  const location = {
    href: "http://localhost/index.html", origin: "http://localhost", protocol: "http:", host: "localhost", hostname: "localhost", port: "",
    pathname: "/index.html", search: "", hash: "", assign() { note("location.assign"); }, replace() { note("location.replace"); }, reload() { note("location.reload"); }, toString() { return this.href; },
  };
  const storage = () => {
    const m = new Map();
    const s = { getItem: (k) => (m.has(String(k)) ? m.get(String(k)) : null), setItem: (k, v) => { m.set(String(k), String(v)); }, removeItem: (k) => { m.delete(String(k)); }, clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null };
    def(s, "length", () => m.size);
    return s;
  };
  class MediaQueryList extends EventTarget {
    constructor(q) { super(); this.media = String(q); this.onchange = null; }
    get matches() { return H.media(this.media); }
    addListener(f) { this.addEventListener("change", f); } removeListener(f) { this.removeEventListener("change", f); }
  }
  const stubObserver = (name) => class { constructor(cb) { this.cb = cb; } observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } };
  class Response {
    constructor(body, init) { init = init || {}; hide(this, "__b", body === undefined || body === null ? "" : String(body)); this.status = init.status === undefined ? 200 : init.status; this.ok = this.status >= 200 && this.status < 300; this.statusText = init.statusText || ""; this.url = init.url || ""; this.headers = new Headers(init.headers); this.bodyUsed = false; this.type = "basic"; this.redirected = false; }
    text() { this.bodyUsed = true; return Promise.resolve(this.__b); }
    json() { this.bodyUsed = true; try { return Promise.resolve(JSON.parse(this.__b)); } catch (e) { return Promise.reject(e); } }
    arrayBuffer() { note("Response.arrayBuffer"); return Promise.resolve(new ArrayBuffer(0)); }
    blob() { note("Response.blob"); return Promise.resolve(null); }
    clone() { return new Response(this.__b, this); }
  }
  class Headers {
    constructor(i) { hide(this, "__m", new Map()); if (i) for (const k of Object.keys(i)) this.__m.set(k.toLowerCase(), String(i[k])); }
    get(k) { const v = this.__m.get(String(k).toLowerCase()); return v === undefined ? null : v; } has(k) { return this.__m.has(String(k).toLowerCase()); }
    set(k, v) { this.__m.set(String(k).toLowerCase(), String(v)); } append(k, v) { this.set(k, v); } delete(k) { this.__m.delete(String(k).toLowerCase()); }
    forEach(f) { this.__m.forEach((v, k) => f(v, k, this)); }
  }
  const fetch = (url) => {
    const u = typeof url === "string" ? url : url && url.url ? url.url : String(url);
    if (/^(https?:)?\/\//i.test(u) && !u.startsWith(location.origin)) { note("fetch of a network address"); return Promise.reject(new TypeError("Failed to fetch")); }
    return new Promise((ok) => { pend.set(H.request(0, u, -1), (good, text) => ok(new Response(good ? text : "", { status: good ? 200 : 404, url: u }))); });
  };
  const b64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const btoa = (s) => { s = String(s); let o = ""; for (let i = 0; i < s.length; i += 3) { const a = s.charCodeAt(i), b = s.charCodeAt(i + 1), c = s.charCodeAt(i + 2); if (a > 255 || b > 255 || c > 255) throw domError("InvalidCharacterError", "The string to be encoded contains characters outside of the Latin1 range."); const n = (a << 16) | ((b || 0) << 8) | (c || 0); o += b64[n >> 18 & 63] + b64[n >> 12 & 63] + (i + 1 < s.length ? b64[n >> 6 & 63] : "=") + (i + 2 < s.length ? b64[n & 63] : "="); } return o; };
  const atob = (s) => { s = String(s).replace(/[\s=]/g, ""); let o = "", bits = 0, n = 0; for (const ch of s) { const v = b64.indexOf(ch); if (v < 0) throw domError("InvalidCharacterError", "The string to be decoded is not correctly encoded."); n = (n << 6) | v; bits += 6; if (bits >= 8) { bits -= 8; o += String.fromCharCode((n >> bits) & 255); } } return o; };
  // a seeded generator, so every run and every thread sees the same numbers
  let seed = 0x9e3779b9;
  const random = () => { seed = (seed + 0x6d2b79f5) | 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  Math.random = random;
  const RealDate = G.Date, EPOCH = 1767225600000; // 1 January 2026, so dates do not depend on when the film is drawn
  class FixedDate extends RealDate { constructor(...a) { if (a.length === 0) super(EPOCH + H.now()); else super(...a); } static now() { return EPOCH + Math.floor(H.now()); } }
  const performance = { now: () => H.now(), timeOrigin: EPOCH, mark() {}, measure() {}, getEntriesByName() { return []; }, getEntriesByType() { return []; }, clearMarks() {}, clearMeasures() {} };
  const cssEscape = (v) => { const s = String(v); let o = ""; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); if (c === 0) o += "\uFFFD"; else if (c >= 1 && c <= 31 || c === 127 || i === 0 && c >= 48 && c <= 57 || i === 1 && c >= 48 && c <= 57 && s.charCodeAt(0) === 45) o += "\\" + c.toString(16) + " "; else if (i === 0 && c === 45 && s.length === 1) o += "\\" + s[i]; else if (c >= 128 || c === 45 || c === 95 || c >= 48 && c <= 57 || c >= 65 && c <= 90 || c >= 97 && c <= 122) o += s[i]; else o += "\\" + s[i]; } return o; };
  const CSS = { supports(a, b) { return H.supports(b === undefined ? String(a) : String(a) + ":" + String(b)); }, escape: cssEscape, px: (n) => n + "px", number: (n) => n };
  const PathCls = G.Path2D;
  const Image = function (w, h) { const i = G.document.createElement("img"); if (w !== undefined) i.width = w; if (h !== undefined) i.height = h; return i; };
  Image.prototype = HTMLImageElement.prototype;
  const win = {
    window: G, self: G, globalThis: G, top: G, parent: G, frames: G, opener: null, closed: false, name: "", length: 0, origin: location.origin, isSecureContext: true, crossOriginIsolated: false,
    location, history: { length: 1, state: null, pushState() {}, replaceState() {}, back() {}, forward() {}, go() {} },
    navigator: { userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36", vendor: "Google Inc.", platform: "Win32", language: "en-US", languages: ["en-US", "en"], hardwareConcurrency: 8, deviceMemory: 8, maxTouchPoints: 0, onLine: true, cookieEnabled: false, webdriver: false, doNotTrack: null, userAgentData: { brands: [{ brand: "Chromium", version: "143" }], mobile: false, platform: "Windows" }, mediaDevices: undefined, clipboard: undefined, sendBeacon() { return false; } },
    screen: { width: H.viewW, height: H.viewH, availWidth: H.viewW, availHeight: H.viewH, colorDepth: 24, pixelDepth: 24, orientation: { type: "landscape-primary", angle: 0, addEventListener() {} } },
    devicePixelRatio: 1, innerWidth: H.viewW, innerHeight: H.viewH, outerWidth: H.viewW, outerHeight: H.viewH, scrollX: 0, scrollY: 0, pageXOffset: 0, pageYOffset: 0, screenX: 0, screenY: 0, screenLeft: 0, screenTop: 0,
    scrollTo() {}, scrollBy() {}, scroll() {}, focus() {}, blur() {}, print() {}, stop() {}, postMessage() { note("window.postMessage"); },
    alert() {}, confirm() { return false; }, prompt() { return null; }, open() { note("window.open"); return null; }, close() {},
    getComputedStyle(el, pseudo) { if (pseudo) note("getComputedStyle with a pseudo element"); return new CSSStyleDeclaration(nodeOf(el), true); },
    matchMedia(q) { return new MediaQueryList(q); },
    getSelection() { return { rangeCount: 0, removeAllRanges() {}, addRange() {}, toString() { return ""; }, getRangeAt() { return new Range(); } }; },
    setTimeout(fn, ms, ...a) { return addTask(fn, ms, a, false); }, clearTimeout: clearTask,
    setInterval(fn, ms, ...a) { return addTask(fn, ms, a, true); }, clearInterval: clearTask,
    setImmediate(fn, ...a) { return addTask(fn, 0, a, false); }, clearImmediate: clearTask,
    requestAnimationFrame(fn) { const id = nextId++; rafs.push({ id, fn }); return id; },
    cancelAnimationFrame(id) { for (const r of rafs) if (r.id === id) r.cancelled = true; },
    requestIdleCallback(fn) { return addTask(() => fn({ didTimeout: false, timeRemaining: () => 50 }), 1, [], false); }, cancelIdleCallback: clearTask,
    queueMicrotask(fn) { Promise.resolve().then(fn); },
    reportError, structuredClone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); },
    fetch, Response, Headers, Request: class { constructor(u) { this.url = String(u); } },
    btoa, atob, performance, Date: FixedDate, CSS, Image,
    localStorage: storage(), sessionStorage: storage(),
    console: {
      log: (...a) => H.log(0, a.map(show).join(" ")), info: (...a) => H.log(0, a.map(show).join(" ")), debug: (...a) => H.log(0, a.map(show).join(" ")),
      warn: (...a) => H.log(2, a.map(show).join(" ")), error: (...a) => H.log(3, a.map(show).join(" ")), trace: (...a) => H.log(0, a.map(show).join(" ")),
      table: (...a) => H.log(0, a.map(show).join(" ")), dir: (...a) => H.log(0, a.map(show).join(" ")), group() {}, groupCollapsed() {}, groupEnd() {}, time() {}, timeEnd() {}, timeLog() {}, count() {}, assert(c, ...a) { if (!c) H.log(3, "Assertion failed: " + a.map(show).join(" ")); }, clear() {},
    },
    Event, CustomEvent, EventTarget, Node, CharacterData, Text, Comment, DocumentFragment, Element, HTMLElement, SVGElement, SVGGraphicsElement, SVGSVGElement, SVGPathElement, Document, HTMLDocument: Document,
    HTMLCanvasElement, HTMLImageElement, HTMLMediaElement, HTMLAudioElement, HTMLVideoElement, HTMLTemplateElement, HTMLScriptElement, HTMLStyleElement, HTMLLinkElement, HTMLAnchorElement, HTMLInputElement, HTMLIFrameElement,
    HTMLDivElement: simple.Div, HTMLSpanElement: simple.Span, HTMLParagraphElement: simple.Paragraph, HTMLHeadingElement: simple.Heading, HTMLBodyElement: simple.Body, HTMLHeadElement: simple.Head, HTMLHtmlElement: simple.Html, HTMLUnknownElement: simple.Unknown,
    HTMLUListElement: simple.UList, HTMLOListElement: simple.OList, HTMLLIElement: simple.LI, HTMLButtonElement: simple.Button, HTMLSourceElement: simple.Source, HTMLPictureElement: simple.Picture,
    NodeList, HTMLCollection: NodeList, NamedNodeMap, Attr, DOMTokenList, CSSStyleDeclaration, Range, DOMRect, DOMRectReadOnly, DOMPoint, DOMPointReadOnly: DOMPoint, DOMMatrix, DOMMatrixReadOnly: DOMMatrix, WebKitCSSMatrix: DOMMatrix,
    FontFace, MediaQueryList,
    ResizeObserver: stubObserver("ResizeObserver"), MutationObserver: stubObserver("MutationObserver"), IntersectionObserver: stubObserver("IntersectionObserver"), PerformanceObserver: stubObserver("PerformanceObserver"),
    AbortController: class { constructor() { this.signal = Object.assign(new EventTarget(), { aborted: false, reason: undefined }); } abort(r) { this.signal.aborted = true; this.signal.reason = r; this.signal.dispatchEvent(new Event("abort")); } },
    DOMException: Error,
    URLSearchParams: class { constructor(s) { hide(this, "__m", new Map()); s = String(s || "").replace(/^\?/, ""); for (const p of s.split("&").filter(Boolean)) { const [k, v = ""] = p.split("="); this.__m.set(decodeURIComponent(k), decodeURIComponent(v)); } } get(k) { return this.__m.has(k) ? this.__m.get(k) : null; } has(k) { return this.__m.has(k); } set(k, v) { this.__m.set(k, String(v)); } toString() { return [...this.__m].map(([k, v]) => encodeURIComponent(k) + "=" + encodeURIComponent(v)).join("&"); } },
  };
  for (const k of Object.keys(win)) { const d = Object.getOwnPropertyDescriptor(win, k); Object.defineProperty(G, k, { value: d.value, writable: true, configurable: true, enumerable: false }); }
  function show(v) { if (typeof v === "string") return v; try { return v instanceof Error ? (v.stack || String(v)) : typeof v === "object" && v !== null ? JSON.stringify(v) : String(v); } catch (e) { return String(v); } }

  // the browser's other names, reported when a script asks for them
  for (const k of ["AudioContext", "webkitAudioContext", "OfflineAudioContext", "AudioWorkletNode", "WebGLRenderingContext", "WebGL2RenderingContext", "GPU", "Worker", "SharedWorker", "ServiceWorker", "WebSocket", "XMLHttpRequest", "EventSource", "BroadcastChannel", "MessageChannel", "OffscreenCanvas", "createImageBitmap", "ImageBitmap", "ImageData", "VideoFrame", "VideoDecoder", "MediaRecorder", "MediaSource", "indexedDB", "caches", "speechSynthesis", "Notification", "PointerEvent", "TouchEvent", "KeyboardEvent", "MouseEvent", "WheelEvent", "Blob", "File", "FileReader", "Intl.Segmenter", "CSSStyleSheet", "CSSRule", "Animation", "KeyframeEffect", "trustedTypes", "visualViewport", "customElements", "ShadowRoot", "HTMLSlotElement", "Path2D.addPath"]) {
    if (k.includes(".") || k in G) {} else
    Object.defineProperty(G, k, { get() { note("window." + k); return undefined; }, set(v) { Object.defineProperty(G, k, { value: v, writable: true, configurable: true }); }, configurable: true, enumerable: false });
  }
  if (!G.crypto) hide(G, "crypto", { getRandomValues(a) { for (let i = 0; i < a.length; i++) a[i] = Math.floor(random() * 256); return a; }, randomUUID() { const h = () => Math.floor(random() * 16).toString(16); return "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, h); }, get subtle() { note("crypto.subtle"); return undefined; } });

  // ---------- canvas ----------
  // CanvasRenderingContext2D and Path2D are natives (page/web.blood); here only what is not hot.
  const C2D = G.CanvasRenderingContext2D;
  if (C2D) {
    const p = C2D.prototype;
    for (const k of ["getImageData", "putImageData", "createImageData", "createPattern", "isPointInPath", "isPointInStroke", "drawFocusIfNeeded", "scrollPathIntoView", "getContextAttributes"]) {
      if (!(k in p)) hide(p, k, function () { note("canvas " + k); if (k === "getImageData" || k === "createImageData") { const w = arguments[k === "createImageData" ? 0 : 2] | 0, h = arguments[k === "createImageData" ? 1 : 3] | 0; return { width: w, height: h, data: new Uint8ClampedArray(Math.max(0, w * h * 4)), colorSpace: "srgb" }; } if (k === "isPointInPath" || k === "isPointInStroke") return false; if (k === "createPattern") return H.paintObject(2); return undefined; });
    }
    class CanvasGradient {
      addColorStop(at, color) {
        at = +at; if (!Number.isFinite(at)) throw new TypeError("The provided double value is non-finite.");
        if (at < 0 || at > 1) throw domError("IndexSizeError", "The provided value (" + at + ") is outside the range (0.0, 1.0).");
        if (!H.gradientStop(this, at, String(color))) throw domError("SyntaxError", "The value provided ('" + color + "') could not be parsed as a color.");
      }
    }
    hide(G, "CanvasGradient", CanvasGradient);
    const gradient = (kind, n, v) => {
      if (v.length < n) throw new TypeError(n + " arguments required, but only " + v.length + " present.");
      const g = Array.from(v).slice(0, n).map(Number); if (!g.every(Number.isFinite)) throw new TypeError("The provided double value is non-finite.");
      if (kind === 1 && (g[2] < 0 || g[5] < 0)) throw domError("IndexSizeError", "The radius provided is negative.");
      return Object.setPrototypeOf(H.gradient(kind, ...g, 0, 0, 0), CanvasGradient.prototype);
    };
    hide(p, "createLinearGradient", function () { return gradient(0, 4, arguments); });
    hide(p, "createRadialGradient", function () { return gradient(1, 6, arguments); });
    hide(p, "createConicGradient", function () { return gradient(2, 3, arguments); });

  }
  if (!G.Path2D) note("Path2D");

  // ---------- the document object ----------
  const document = wrap(0);
  hide(G, "document", document);
  hide(G, "__hf", G.__hf || {});
  hide(G, "__timelines", G.__timelines || {});
  if (!G.__hyperframes) hide(G, "__hyperframes", { getVariables: () => JSON.parse(H.variables("")) });
  for (const k of ["addEventListener", "removeEventListener", "dispatchEvent"]) hide(G, k, EventTarget.prototype[k]);
})(globalThis);

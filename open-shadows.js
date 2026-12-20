// Runs in the page's own context before Reddit's code. Reddit can build components
// with "closed" shadow roots, which hide their insides from extensions. This makes
// every shadow root open so content.js can find the popup inside it.
(() => {
  const original = Element.prototype.attachShadow;
  Element.prototype.attachShadow = function (init) {
    return original.call(this, { ...init, mode: "open" });
  };
})();

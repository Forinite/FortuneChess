/** Board colours: [light square, dark square]. */
export const THEMES = {
  Walnut: ["#ecdcb9", "#b0895d"],
  Sage: ["#e9ecda", "#7d9a6b"],
  Slate: ["#dde2e6", "#7b8fa1"],
  Rose: ["#f1e0dc", "#b27a7f"],
  Mono: ["#e6e6e6", "#8f8f8f"],
};
export const DEFAULT_THEME = "Walnut";
export const themeVars = (name) => {
  const [light, dark] = THEMES[name] || THEMES[DEFAULT_THEME];
  return { "--sq-light": light, "--sq-dark": dark };
};

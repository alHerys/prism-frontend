/**
 * The parties behind PRISM and PRISM itself, in their own colours under the Masuk form. Each
 * `src` is a static file in `public/`; while a file is missing the page shows a box with the name.
 */
export const partnerLogos: readonly {
  name: string;
  src: string | null;
  width?: number;
  height?: number;
}[] = [
  { name: "Pertamina Patra Niaga", src: "/pertamina.svg", width: 168, height: 50 },
  {
    name: "Universitas Brawijaya",
    src: "/logos/universitas-brawijaya.png",
    width: 159,
    height: 160,
  },
  { name: "FILKOM UB", src: "/logos/filkom-ub.png", width: 719, height: 160 },
  { name: "PRISM", src: "/prism_expand.svg", width: 1200, height: 400 },
];

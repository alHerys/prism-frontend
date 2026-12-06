import { standardUnit } from "../../../../modules/historical-prices/domain/estimate-aid";

/**
 * How close each uraian of the synthetic Bank Data OE means to a few sample words, as a search by
 * meaning once scored them: the ten closest of their Satuan Standar, highest first. The mock
 * runtime has Acuan Mirip only for these words.
 */
const SIMILAR_RANKINGS: readonly {
  words: string;
  unit: string;
  ranking: readonly (readonly [uraian: string, score: number])[];
}[] = [
  {
    words: "katup gerbang 6 inci",
    unit: "bh",
    ranking: [
      ["Gate valve 150# diameter 6 inci", 0.807],
      ["Gate valve ANSI 150 flanged dia. 6 inci", 0.8033],
      ["Tee diameter 6 inci", 0.7673],
      ["Gate valve 150# diameter 8 inci", 0.76],
      ["Gate valve ANSI 150 flanged dia. 8 inci", 0.7593],
      ["Check valve swing ANSI 150 flanged dia. 6 inci", 0.7573],
      ["Gate valve 150# diameter 10 inci", 0.7565],
      ["Gate valve ANSI 150 flanged dia. 10 inci", 0.7556],
      ["Gasket spiral wound 6 inci", 0.7523],
      ["Gate valve ANSI 150 flanged dia. 4 inci", 0.7518],
    ],
  },
  {
    words: "lampu tahan ledak",
    unit: "bh",
    ranking: [
      ["Lampu LED kedap ledakan 40 W", 0.7948],
      ["Push button stasiun kedap ledakan", 0.7072],
      ["Lampu darurat dengan baterai", 0.6985],
      ["Alat pemadam api ringan powder 6 kg", 0.6493],
      ["Switch tekanan rendah", 0.6457],
      ["Detektor asap", 0.6447],
      ["High point vent dengan katup", 0.6413],
      ["Rambu jalur evakuasi fotoluminesen", 0.6396],
      ["Rambu K3 pelat aluminium reflektif", 0.6383],
      ["Low point drain dengan katup", 0.6359],
    ],
  },
  {
    words: "sewa kantor lapangan",
    unit: "ls",
    ranking: [
      ["Kantor lapangan dan gudang material sementara", 0.781],
      ["Direksi keet dan gudang sementara", 0.6914],
      ["Mobilisasi peralatan kerja ke lokasi", 0.6801],
      ["Direksi keet sementara", 0.6799],
      ["Pengangkutan peralatan dan tenaga kerja ke lokasi", 0.668],
      ["Pengurusan izin kerja dan permit harian", 0.6649],
      ["Mobilisasi dan demobilisasi peralatan ke DPPU", 0.6556],
      ["Mobilisasi peralatan dan material", 0.6533],
      ["Penerangan kerja sementara", 0.6511],
      ["Laporan harian, mingguan, dan bulanan beserta dokumentasi foto", 0.6407],
    ],
  },
  {
    words: "pipa 4 inch",
    unit: "m",
    ranking: [
      ["Pipa PVC diameter 4 inci", 0.7913],
      ["Pemasangan pipa diameter 4 inci", 0.7713],
      ["Pipa baja karbon SCH 40 diameter 4 inci", 0.7549],
      ["Pipa PVC diameter 1 inci", 0.7393],
      ["Pemotongan dan pembongkaran pipa lama dia. 4 inci", 0.7368],
      ["Pipa baja karbon API 5L Gr. B Sch. 40 seamless dia. 4 inci", 0.7255],
      ["Pemasangan pipa diameter 8 inci", 0.7176],
      ["Pipa baja karbon SCH 40 diameter 8 inci", 0.7171],
      ["Pipa baja karbon SCH 40 diameter 6 inci", 0.7162],
      ["Pemasangan pipa diameter 6 inci", 0.7153],
    ],
  },
];

const wordsOf = (text: string) => text.toLowerCase().split(/\s+/).filter(Boolean).join(" ");

/**
 * The score of an uraian for the words and satuan asked, capital letters and spaces aside; absent
 * for words without a sample ranking. An uraian outside the ranking has no score.
 */
export function sampleSimilarity(
  description: string,
  unit: string,
): ((uraian: string) => number | undefined) | undefined {
  const words = wordsOf(description);
  const sample = SIMILAR_RANKINGS.find(
    (entry) => entry.words === words && standardUnit(entry.unit) === standardUnit(unit),
  );
  if (!sample) return undefined;
  const scores = new Map(sample.ranking.map(([uraian, score]) => [wordsOf(uraian), score]));
  return (uraian) => scores.get(wordsOf(uraian));
}

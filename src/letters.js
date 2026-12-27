// The letters of the curtain: only Japanese ones. From a dot to the densest kanji, so that light and dark can be written.
// MARKS: dots, strokes and corner brackets. They follow edges and thin out into light; the ones after them read as writing.
const MARKS = [...'　・、。ー…‥「」『』ヽヾ゛゜丶丿一二三ノ乙'];

// Calm places are written with old texts, down the columns and from right to left, as on a scroll. Every material has its own.
// All are many centuries old and belong to everybody.
export const TEXTS = {
  spring: '春はあけぼのやうやう白くなりゆく山ぎは少しあかりて紫だちたる雲のほそくたなびきたる夏は夜月のころはさらなり', // Sei Shonagon, about 1000: leaves and grass
  bells: '祇園精舎の鐘の声諸行無常の響きあり沙羅双樹の花の色盛者必衰の理をあらはす奢れる人も久しからず只春の夜の夢のごとし', // The Tale of the Heike, 13th century: gates, wood, roofs
  river: 'ゆく河の流れは絶えずしてしかももとの水にあらず淀みに浮かぶうたかたはかつ消えかつ結びて久しくとどまりたるためしなし', // Kamo no Chomei, 1212: water
  stones: '古池や蛙飛びこむ水の音閑さや岩にしみ入る蝉の声夏草や兵どもが夢の跡荒海や佐渡に横たふ天の河', // Basho, 1680s: ground, stone, far mountains
  sword: '千日の稽古を鍛とし万日の稽古を錬とす', // Miyamoto Musashi, 1645: the fighters
  iroha: '色は匂へど散りぬるを我が世誰ぞ常ならむ有為の奥山今日越えて浅き夢見じ酔ひもせず', // every sound of the language once, 10th century: sky and all the rest
};
const NAMES = Object.keys(TEXTS), row = (name) => NAMES.indexOf(name);
// Which text a material is written with, in the order of ID (kit.js).
export const WRITTEN = ['iroha', 'stones', 'stones', 'spring', 'spring', 'bells', 'bells', 'bells', 'stones', 'bells', 'sword', 'sword', 'sword', 'iroha', 'iroha', 'stones', 'river', 'river', 'bells', 'iroha'].map(row);

const KANA = 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをんアイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン';
// From light to heavy: few strokes to very many.
const KANJI = '人入八十力刀大小川山口上下土士千天水火木月日中心少生白石立目旦里雨空虫糸見足車金門長青音風飛食馬鳥魚黒雪雲星琴無番道遠夢楽塩電墓慕幕墨龍霧霜露闇艦響鐘鷹籠轟鬱麗鬼魔騎驚';
export const GLYPHS = [...new Set([...MARKS, ...KANA, ...Object.values(TEXTS).join(''), ...KANJI])];
export const FIRST = MARKS.length; // from here on, signs that read as writing

// The texts as numbers of letters, one row each, repeated to the same length.
export const LENGTHS = NAMES.map((n) => TEXTS[n].length), LONGEST = Math.max(...LENGTHS);
export const LINES = NAMES.map((n) => Array.from({ length: LONGEST }, (_, i) => GLYPHS.indexOf(TEXTS[n][i % TEXTS[n].length])));

// Signs that mean something, drawn large: they hang in the evening clouds and lie here and there on the land.
export const SIGNS = [...'影雪風月花夢刀火水山空心夜星雲雨桜竹松川道声光闇音剣侍神鬼龍鶴灯霧霜春秋冬命魂絆祈永遠静'];

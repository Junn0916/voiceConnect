// Keep playback tied to a stable room. Titles in all interface languages
// are alternate ways of finding the same recording.
function liveSampleTitle(entry, pack) {
  if (entry.extra) return pack.extras[entry.id][0];
  if (entry.board === 1) return pack.movies[entry.id][0];
  return pack.subjects[entry.labelIndex];
}

function liveSearchKey(text) {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .normalize("NFD")
    .replace(/(\p{Script=Latin})\p{M}+/gu, "$1")
    .normalize("NFC")
    .replace(/[\p{P}\p{S}\p{Z}\p{C}\s]/gu, "");
}

function createLiveSearch(entries, content) {
  // Common alternative titles not covered by the localized display names.
  const aliases = {
    三体: ["三體", "三体问题", "Three Body Problem", "3 Body Problem", "santi"],
    百年孤独: ["百年孤獨", "bainiangudu"],
    小王子: ["xiaowangzi"],
    挪威的森林: ["nuoweidesenlin"],
    活着: ["活著", "huozhe"],
    银河系漫游指南: ["銀河系漫遊指南", "yinheximanyouzhinan"],
    1984: ["一九八四", "Nineteen Eighty-Four"],
    霍比特人: ["哈比人", "huobiteren"],
    献给阿尔吉侬的花束: ["獻給阿爾吉儂的花束", "献给阿尔吉农的花束", "xiangeiaerjinongdehuashu"],
    局外人: ["juwairen", "The Outsider"],
    傲慢与偏见: ["傲慢與偏見", "aomanyupianjian"],
    海边的卡夫卡: ["海邊的卡夫卡", "haibiandekafuka"],
    围城: ["圍城", "weicheng"],
    福尔摩斯探案集: ["福爾摩斯探案集", "fuermositananji", "Sherlock Holmes"],
    解忧杂货店: ["解憂雜貨店", "jieyouzahuodian"],
    海底两万里: ["海底兩萬里", "haidiliangwanli", "20000 Leagues Under the Sea"],
    葬送的芙莉莲: [
      "葬送的芙莉蓮",
      "芙莉莲",
      "芙莉蓮",
      "zangsongdefulilian",
      "Sousou no Frieren",
      "Frieren Beyond Journey's End",
    ],
    迷宫饭: ["迷宮飯", "migongfan", "Dungeon Meshi"],
    进击的巨人: ["進擊的巨人", "jinjidejuren", "Shingeki no Kyojin", "AOT"],
    海贼王: ["海賊王", "航海王", "haizeiwang", "hanghaiwang"],
    来自深渊: ["來自深淵", "laizishenyuan", "メイドインアビス"],
    钢之炼金术师: [
      "鋼之鍊金術師",
      "鋼之煉金術師",
      "钢炼",
      "gangzhilianjinshushi",
      "Fullmetal Alchemist Brotherhood",
      "FMA",
      "FMAB",
    ],
    灌篮高手: ["灌籃高手", "guanlangaoshou"],
    星际牛仔: ["星際牛仔", "xingjiniuzai"],
    排球少年: ["paiqiushaonian", "Haikyuu"],
    新世纪福音战士: ["新世紀福音戰士", "xinshijifuyinzhanshi", "EVA", "Neon Genesis Evangelion"],
    鬼灭之刃: ["鬼滅之刃", "guimiezhiren", "Kimetsu no Yaiba"],
    夏目友人帐: ["夏目友人帳", "xiamuyourenzhang", "Natsume Yuujinchou"],
    咒术回战: ["咒術迴戰", "zhoushuhuizhan", "JJK"],
    死亡笔记: ["死亡筆記", "siwangbiji"],
    火影忍者: ["huoyingrenzhe", "Naruto Shippuden"],
    乒乓: ["pingpang", "Ping Pong the Animation"],
    星际穿越: ["星際穿越", "星際效應", "星际效应", "xingjichuanyue"],
    千与千寻: ["千與千尋", "神隱少女", "qianyuqianxun"],
    盗梦空间: ["盜夢空間", "全面啟動", "daomengkongjian"],
    "你的名字。": ["Kimi no Na wa", "nidemingzi"],
  };
  const indexed = new Map(),
    byTitle = new Map();
  const row = (text) => ({ text, key: liveSearchKey(text) });
  for (const entry of entries) {
    const localized = Object.values(content).map((pack) => liveSampleTitle(entry, pack));
    const zh = liveSampleTitle(entry, content.zh);
    const names = [...new Set(localized)].map(row);
    for (const alias of aliases[zh] || []) {
      names.push({ text: zh, key: liveSearchKey(alias) });
    }
    indexed.set(entry.subject, names);
    for (const { key } of names) byTitle.set(entry.board + "-" + key, entry.subject);
  }
  // Also recognize a typed invitation when its creator used another language.
  function titleSubject(board, title) {
    return byTitle.get(board + "-" + liveSearchKey(title));
  }
  function sampleFor(entry) {
    if (!entry.key) return entry.subject;
    return entry.sample || titleSubject(entry.board, entry.title);
  }
  function find(catalog, query, locale) {
    const key = liveSearchKey(query);
    if (!key) return [];
    const tokens = query.trim().split(/\s+/u).map(liveSearchKey).filter(Boolean);
    const hits = [];
    for (const entry of catalog) {
      const base = entry.key ? entry.title : liveSampleTitle(entry, content[locale]);
      const local = row(base);
      const candidates = indexed.get(sampleFor(entry)) || [];
      let rank = Infinity,
        matched = "",
        direct = false;
      for (const name of [local, ...candidates]) {
        let score;
        if (name.key === key) score = 0;
        else if (name.key.startsWith(key)) score = 1;
        else if (name.key.includes(key)) score = 2;
        else if (
          tokens.length > 1 &&
          tokens.every((t) =>
            name.text.split(/[\s\p{P}]+/u).some((word) => liveSearchKey(word).startsWith(t)),
          )
        )
          score = 3;
        else continue;
        if (score < rank) {
          rank = score;
          matched = name.text;
          direct = name === local;
          if (score === 0) break;
        }
      }
      if (rank < Infinity) hits.push({ entry, rank, matched, direct });
    }
    // Exact titles outrank incidental substrings from other languages.
    const exact = hits.some((hit) => hit.rank === 0);
    return hits
      .filter((hit) => !exact || hit.direct || hit.rank <= 1 || hit.entry.key)
      .sort(
        (a, b) =>
          Number(!!b.entry.key) - Number(!!a.entry.key) ||
          a.rank - b.rank ||
          Number(b.direct) - Number(a.direct),
      );
  }
  return { find, sampleFor, titleSubject };
}

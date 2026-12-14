import type { Strategy } from '../types';

type Pair = [cardId: string, itemId: string];

/** 第一組為建議首發。伺服器與選牌畫面共用相同的異獸、裝備配對。 */
function deck(
  id: string,
  strategy: Strategy,
  name: string,
  style: string,
  plan: string,
  ...members: [Pair, Pair, Pair]
) {
  return { id, strategy, name, style, plan, members };
}

export type Deck = ReturnType<typeof deck>;

export const DECKS: Deck[] = [
  deck('flood', 'storm', '洪濤先聲', '群體降速',
    '化蛇用「洪水」讓全場敵人降速。換夔接「風雨」收掉一隻，或讓雷神用免費的「鼓腹」引雷。',
    ['huashe', 'ranyiyu'], ['kui', 'guanguan'], ['leishen', 'mingshe']),
  deck('antlers', 'storm', '白鹿渡雷', '防守轉攻',
    '夫諸先用「大水」降速。對方若換獸解掉降速，就改派天狗用「禦凶」傳盾，讓應龍有時間重新「畜水」。',
    ['fuzhu', 'menghuai'], ['yinglong', 'danghu'], ['tiangou', 'qitu']),
  deck('rain', 'storm', '凶犁驟雨', '單體爆發',
    '應龍先以「畜水」降速，再用「斬蚩尤」必中。若對方頻繁換位，就派畢方用「焚翼」施壓，文鰩魚留作高速收尾。',
    ['yinglong', 'ranyiyu'], ['bifang', 'feiyi'], ['wenyaoyu', 'jiao']),
  deck('drum', 'storm', '流波鳴鼓', '暈眩壓制',
    '夔用當扈助戰讓「夔鼓」必中。趁敵人暈眩時用「雷吼」降速，或換燭陰延續控制。夫諸負責擋火。',
    ['kui', 'danghu'], ['zhuyin', 'jiao'], ['fuzhu', 'feiyu']),
  deck('marsh', 'storm', '雷澤斷流', '資源封鎖',
    '雷神用「震懾」搭配鳴蛇削減敵方資源，下一輪以「鼓腹」引雷。對方靠護盾拖時間時，換赤鱬釋盾。',
    ['leishen', 'mingshe'], ['huashe', 'jiao'], ['chiru', 'xuangui']),

  deck('wildfire', 'blight', '章莪野火', '群體侵蝕',
    '畢方用「野火燎原」配肥遺疊侵蝕。敵人血量還高就留著持續扣血，急需回血時再換九尾狐或相柳噬蝕。',
    ['bifang', 'feiyi'], ['jiuweihu', 'danghu'], ['xiangliu', 'menghuai']),
  deck('fox', 'blight', '青丘惑心', '削攻吸血',
    '九尾狐先「魅惑」降攻並施加侵蝕，再用「九尾焰」回血。遇到水獸，換狍鴞反打，天狗可先傳盾護送。',
    ['jiuweihu', 'danghu'], ['paoxiao', 'guanguan'], ['tiangou', 'qitu']),
  deck('nine', 'blight', '九首澤國', '消耗續航',
    '相柳用「毒沼」配合場地扣血，受傷後再用「九首噬」。赤鱬能清除負面狀態，朱厭則能接手消耗侵蝕。',
    ['xiangliu', 'lu'], ['chiru', 'feiyu'], ['zhuyan', 'bowei']),
  deck('war', 'blight', '赤足兵燹', '蓄力強攻',
    '朱厭先用「擂擊」搭配肥遺掛侵蝕，再以「兵燹」追擊。預判對手換位時可改用「戰意」，保留攻擊優勢。',
    ['zhuyan', 'feiyi'], ['bifang', 'jiao'], ['leishen', 'guanguan']),
  deck('hunger', 'blight', '鉤吾饕宴', '殘血反撲',
    '狍鴞以「噬咬」起手，資源夠時用「吞天」噬蝕，不夠就靠「貪食」續戰。換鳳皇可中止鉤吾之山的雙方扣血。',
    ['paoxiao', 'menghuai'], ['fenghuang', 'xuangui'], ['jiuweihu', 'feiyi']),

  deck('sea', 'stone', '精衛填海', '快速滿石',
    '精衛用「不屈」搭配帝江，一輪存滿三枚木石。接「填海」破防，或留給猙的「獨角衝」和窮奇的「食人」。',
    ['jingwei', 'dijiang'], ['zheng', 'danghu'], ['qiongqi', 'sanzugui']),
  deck('claw', 'stone', '五尾裂岩', '破防追擊',
    '猙用「擊石」配三足龜累積三枚木石。對手防禦高時先用「五尾掃」削防，再決定用「獨角衝」或交給乘黃收尾。',
    ['zheng', 'sanzugui'], ['chenghuang', 'jiao'], ['wenyaoyu', 'ranyiyu']),
  deck('quills', 'stone', '邽山伏擊', '一擊重創',
    '窮奇用「蝟毛」降防並存兩枚石，再用當扈確保「食人」命中。遇火系可換文鰩魚存石，交給猙進攻。',
    ['qiongqi', 'danghu'], ['wenyaoyu', 'dijiang'], ['zheng', 'bowei']),
  deck('night', 'stone', '夜飛雙潮', '高速接力',
    '文鰩魚用「大穰」配鹿蜀存滿木石，換精衛搶先填海。遇到水獸則先「躍浪」降速，交給應龍引雷。',
    ['wenyaoyu', 'lushu'], ['jingwei', 'jiaochong'], ['yinglong', 'guanguan']),
  deck('years', 'stone', '千歲長風', '再生蓄石',
    '乘黃靠「千歲」邊回血邊蓄石，用「長風」收尾。若要保留木石，就換鸞鳥建立護盾，再傳給窮奇。',
    ['chenghuang', 'ershu'], ['luanniao', 'qitu'], ['qiongqi', 'lushu']),

  deck('feather', 'peace', '丹穴鳳羽', '淨化反攻',
    '鳳皇用「浴火」解除侵蝕，或先用「天下安寧」再接「丹羽」釋盾。面對水獸可傳盾給燭陰反擊。',
    ['fenghuang', 'guanguan'], ['zhuyin', 'xuangui'], ['chiru', 'lu']),
  deck('song', 'peace', '五采和鳴', '護盾接力',
    '鸞鳥用「安寧」治療並獲盾。預判對方進攻時傳盾給天狗或鳳皇，再用「疾撲」或「丹羽」破盾。',
    ['luanniao', 'qinggeng'], ['tiangou', 'jiao'], ['fenghuang', 'min']),
  deck('watch', 'peace', '陰山守夜', '先手破盾',
    '天狗登場即有鵸鵌護盾，可直接「疾撲」。若對手先蓄力，就傳盾給赤鱬釋盾，或讓夔安全起手。',
    ['tiangou', 'qitu'], ['chiru', 'heluoyu'], ['kui', 'guanguan']),
  deck('spring', 'peace', '英水回春', '解控續戰',
    '赤鱬先用「清疥」淨化並獲盾，再以「潛流」反擊。若對方改打消耗，換相柳侵蝕，讓九尾狐接手噬蝕。',
    ['chiru', 'lu'], ['xiangliu', 'qinggeng'], ['jiuweihu', 'feiyi']),
  deck('dusk', 'peace', '鍾山晝夜', '控速反擊',
    '燭陰以「息為風」加速並獲盾，再接「鍾山之雷」。若對手即將重擊，可用當扈搭配「瞑為夜」封住下輪出招。',
    ['zhuyin', 'danghu'], ['fuzhu', 'feiyu'], ['luanniao', 'xuangui']),
];

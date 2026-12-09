# 卡圖生成提示詞

畫風參考簡報《山海經異獸對戰桌遊》的卡面：**水墨畫、宣紙底、局部上色（依屬性）**。
卡框、文字、印章都由遊戲畫面另外畫，**圖片本身只要插畫，不要有字、框或印章**。

## 用法

1. 每張圖的提示詞 = 下面的「共同畫風」＋該張的「主體描述」。
2. 比例：大型異獸 **4:5 直式**、小型異獸 **1:1 方形**、場地 **16:9 橫式**。
3. 生成後用表格裡的 **檔名** 存檔（png 或 jpg 都可以），放進同一個資料夾。
4. 匯入遊戲（自動裁切、縮小、轉 WebP）：

   ```
   pip install pillow
   python tools/import_art.py artwork/generated
   ```

5. 還沒有圖的卡，遊戲會自動顯示水墨字卡，不會壞掉。

## 共同畫風（每張都加在最前面）

> Traditional Chinese ink-wash painting (水墨畫) on aged rice paper, with selective color accents. Expressive brush strokes, soft ink gradients, muted parchment tones, distant misty ink-wash mountains. Illustration only: no text, no lettering, no calligraphy, no frame, no border, no seal stamps.

屬性配色：火 → vermilion-red accents；水 → indigo-blue accents；風 → celadon-green accents；雷 → purple lightning and gold accents。

## 大型異獸（4:5 直式）

| 狀態 | 檔名 | 異獸 | 主體描述 |
|---|---|---|---|
| ✅ | bifang | 畢方（火） | The mythical bird Bifang: crane-like, single leg, teal-green body with red markings, white beak, wings and tail wreathed in vermilion flames. |
| ✅ | jiuweihu | 九尾狐（火） | An elegant fox with pale gold fur and nine flowing tails whose tips burn with orange foxfire, on a misty green hill. |
| ✅ | fenghuang | 鳳皇（火） | A phoenix shaped like a rooster with five-colored patterned plumage and a long sweeping tail, wings spread above cinnabar-red cliffs. |
| ✅ | zhuyan | 朱厭（火） | A powerful ape with a white head and red feet crouching on a rocky ridge, embers and smoke of distant battle behind it. |
| ✅ | zheng | 猙（火） | A red leopard-like beast with five whipping tails and a single horn on its forehead, roaring on a barren rocky peak. |
| ✅ | xiangliu | 相柳（水） | An enormous nine-headed serpent coiling through a dark poisonous marsh, heads rising in different directions. |
| ✅ | huashe | 化蛇（水） | A creature with a jackal's body, bird wings and a serpentine lower body, slithering forward as floodwaters surge behind it. |
| ✅ | fuzhu | 夫諸（水） | A graceful white deer with four branching antlers standing in rising flood water. |
| ✅ | wenyaoyu | 文鰩魚（水） | A carp-like fish with bird wings gliding over sea waves under a pale moon at night. |
| ✅ | chiru | 赤鱬（水） | A large reddish fish with a calm human-like face swimming through a clear river among reeds. |
| ✅ | qiongqi | 窮奇（風） | A fierce ox-like beast covered in bristling hedgehog quills, snarling as winds whip around it on a craggy summit. |
| ✅ | tiangou | 天狗（風） | A wildcat-like beast with a white head leaping through wind-blown clouds over a dark mountain. |
| ✅ | chenghuang | 乘黃（風） | A fox-like steed with a horn on its back galloping on the wind across open plains. |
| ✅ | jingwei | 精衛（風） | A small crow-like bird with a patterned head, white beak and red feet, carrying a twig over the stormy East Sea. |
| ✅ | luanniao | 鸞鳥（風） | A pheasant-like bird with five-colored plumage and a long tail singing among drifting clouds. |
| ✅ | kui | 夔（雷） | A one-legged ox-like beast with a blue-grey hornless body emerging from the sea amid storm and lightning. |
| ✅ | leishen | 雷神（雷） | A thunder god with a dragon's body and a human head drumming on its own belly in a stormy marsh. |
| ✅ | yinglong | 應龍（雷） | A winged dragon soaring through storm clouds, bringing rain and lightning. |
| ✅ | zhuyin | 燭陰（雷） | A colossal red serpent with a human face coiled around a mountain, the sky half day and half night. |
| ✅ | paoxiao | 狍鴞（雷） | A fierce beast with a goat's body, human face, tiger teeth and human hands, eyes under its armpits. |

## 小型異獸道具（1:1 方形）

| 狀態 | 檔名 | 異獸 | 主體描述 |
|---|---|---|---|
| ✅ | bowei | 猼訑 | A goat with nine tails and four ears, its eyes on its back. |
| ✅ | xuangui | 旋龜 | A black turtle with a bird's head and a snake's tail. |
| ✅ | jiao | 狡 | A dog with leopard spots and ox horns. |
| ✅ | sanzugui | 三足龜 | A three-legged turtle resting by a stream. |
| ✅ | danghu | 當扈 | A pheasant-like bird flying by flapping the feathers on its neck. |
| ✅ | dijiang | 帝江 | A faceless round yellow-red creature with six legs and four wings, dancing. |
| ✅ | menghuai | 孟槐 | A porcupine-like beast with red bristles. |
| ✅ | feiyu | 飛魚 | A flying fish with red patterns leaping from the water. |
| ✅ | min | 鴖 | A small kingfisher-like bird with a red beak. |
| ✅ | guanguan | 灌灌 | A dove-like bird calling from a branch. |
| ✅ | ershu | 耳鼠 | A rat with a rabbit's head and a deer's body, gliding with its tail. |
| ✅ | qinggeng | 青耕 | A magpie-like bird with a blue body, white beak, white eyes and white tail. |
| ✅ | lu | 鯥 | An ox-like fish with a snake's tail and wings, resting on a hillside. |
| ✅ | heluoyu | 何羅魚 | A fish with one head and ten bodies. |
| ✅ | lushu | 鹿蜀 | A horse with a white head, tiger stripes and a red tail. |
| ✅ | qitu | 鵸鵌 | A crow-like bird with three heads and six tails. |
| ✅ | feiyi | 肥遺 | A snake with six legs and four wings over cracked drought-stricken land. |
| ✅ | ranyiyu | 冉遺之魚 | A fish with a snake's head and six legs. |
| ✅ | jiaochong | 驕蟲 | A two-headed humanoid surrounded by a swarm of bees. |
| ✅ | mingshe | 鳴蛇 | A snake with four wings. |

## 場地（16:9 橫式，只畫風景、不要有異獸）

| 狀態 | 檔名 | 場地 | 主體描述 |
|---|---|---|---|
| ✅ | zhange | 章莪之山 | A barren jade-green mountain with no grass or trees, scattered with jade stones, wisps of fire on the ridges. |
| ✅ | qingqiu | 青丘之山 | Green hills, jade on the sunny slopes, blue-green mineral pigments on the shady slopes, soft mist. |
| ✅ | danxue | 丹穴之山 | Cinnabar-red cliffs with caves, golden light and drifting clouds. |
| ✅ | xiaoci | 小次之山 | A rugged mountain pass with distant war banners and smoke. |
| ✅ | gonggong | 共工之臺 | A ruined ancient terrace beside a dark poisonous marsh. |
| ✅ | yangshan | 陽山 | A mountain town overwhelmed by a great flood. |
| ✅ | aoan | 敖岸之山 | A riverside mountain with rising flood waters and mist. |
| ✅ | guanshui | 觀水 | A wide river flowing into the sea, a harvest of golden fields on its banks. |
| ✅ | yingshui | 英水 | A clear river flowing out of green hills, reeds and stones. |
| ✅ | guishan | 邽山 | A jagged windswept summit with howling winds. |
| ✅ | yinshan | 陰山 | A shadowy northern mountain under dark clouds. |
| ✅ | baimin | 白民之國 | Pale open plains of a distant land, wind sweeping across grass. |
| ✅ | fajiu | 發鳩之山 | A mountain by the East Sea, mulberry trees, waves crashing below. |
| ✅ | nuchuang | 女床之山 | A peaceful mountain with colorful clouds and calm light. |
| ✅ | liubo | 流波山 | A mountain island in the East Sea amid storm and lightning. |
| ✅ | leize | 雷澤 | A vast marsh under thunderclouds, lightning reflected in the water. |
| ✅ | xiongli | 凶犁土丘 | A desolate earthen hill under a downpour of rain. |
| ✅ | zhongshan | 鍾山 | A towering northern mountain, the sky split between day and night. |
| ✅ | gouwu | 鉤吾之山 | A bleak mountain of jade and copper with withered trees. |

import { COMBOS, RULES, STRATEGIES } from '@shanhai/shared';

export default function Rules({ onClose }: { onClose: () => void }) {
  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <button className="icon-btn close" onClick={onClose}>
          ✕
        </button>
        <h2>規則速覽</h2>

        <h3>勝利條件</h3>
        <ul>
          <li>1 對 1：先擊倒對手 {RULES.koToWin['1v1']} 隻大型異獸獲勝。</li>
          <li>2 對 2：先合計擊倒對方隊伍 {RULES.koToWin['2v2']} 隻大型異獸的隊伍獲勝。</li>
          <li>雙方在同一個結算時點同時達成，判定平手。</li>
        </ul>

        <h3>開局</h3>
        <ol>
          <li>從 {RULES.candidateCount} 張大型異獸中選 {RULES.teamSize} 隻。每手有兩組流派可直接選用，也可混搭。</li>
          <li>從 {RULES.candidateCount} 張小型異獸候選卡中選 {RULES.teamSize} 隻，分別裝備給大型異獸。</li>
          <li>暗選首隻出戰異獸，所有人同時揭曉；登場時啟動場地與道具效果。</li>
        </ol>

        <h3>流派與連攜</h3>
        <ul>
          {Object.values(STRATEGIES).map((s) => <li key={s.name}><b>{s.name}</b>　{s.tip}</li>)}
          <li>木石每位玩家最多存 {RULES.maxStones} 枚，換位與倒下都保留。傳盾持續到下輪結束。</li>
          {Object.values(COMBOS).map((c) => <li key={c.name}><b>{c.name}</b>　{c.desc}。</li>)}
          <li>條件不符仍可照常出招。命中才消耗，額外傷害在屬性倍率後、減傷前計入。同速攻擊可同時利用原有狀態。</li>
        </ul>
        <h3>每一輪</h3>
        <ol>
          <li>
            <b>同時選擇行動</b>：使用一個招式，或換上一隻備戰異獸。使用招式時<b>先支付資源</b>，就算沒命中或被先擊倒也不退還。
          </li>
          <li>
            每隻小型異獸每局可<b>助戰一次</b>，先點助戰再選招。自身效果在排序前發動，對敵效果只附加給命中的目標。落空也會用掉次數，換位不會發動。
          </li>
          <li>
            <b>依速度結算</b>：由快到慢，同速同時發生。換位依新上場者速度排序，同速先換，新上場者本輪不能出招。
          </li>
          <li>
            每個目標分開擲六面骰。達門檻後，敵方目標每快 1 點有 {RULES.dodgePerSpeed}% 機會閃避，最高 {RULES.maxDodge}%。同速、較慢或己方目標無額外閃避。必中跳過兩項限制。
          </li>
          <li>
            選招顯示當前命中率。換位、助戰或先手降速會改變實際閃避，本輪順序不重排。未命中沒有傷害與附帶效果。
          </li>
          <li>
            <b>傷害</b>＝攻擊 ＋ 招式威力 − 目標防禦（≤ 0 則為 0）。招式屬性克制目標 → ×2；被目標克制 → 減半（無條件進位）。
          </li>
          <li>
            <b>回合結束</b>：持續效果結算，存活異獸資源各 +{RULES.resourceRegen}（上限 {RULES.maxResource}）。倒下的玩家選擇替補上場。
          </li>
        </ol>

        <h3>屬性相剋</h3>
        <div className="cycle">
          <span className="seal seal-water seal-md">水</span> 剋 <span className="seal seal-fire seal-md">火</span> 剋{' '}
          <span className="seal seal-wind seal-md">風</span> 剋 <span className="seal seal-thunder seal-md">雷</span> 剋{' '}
          <span className="seal seal-water seal-md">水</span>
        </div>

        <h3>場地與道具</h3>
        <ul>
          <li>大型異獸登場時啟動卡上的山川場地，取代原本的場地；同時登場的場地並存；同一場地重複登場會疊加層數。</li>
          <li>小型異獸道具只在裝備者在場時生效；離場時異獸身上的狀態與增益全部清除。</li>
        </ul>

        <h3>狀態</h3>
        <ul>
          <li>施加當輪不扣持續時間，之後每輪結束 −1。同類狀態的數值與回合數相加，護盾各取較高值。淨化可移除侵蝕、暈眩與攻防速下降。</li>
          <li>暈眩：下一輪的行動失敗。侵蝕：每輪結束失去體力。再生：每輪結束回復體力。護盾：減少受到的傷害。</li>
        </ul>

        <h3>其他</h3>
        <ul>
          <li>2 對 2 攻擊可指定對方任一隻出戰異獸；目標在你出招前倒下時，會改打另一隻。</li>
          <li>每輪選擇時限 {RULES.actionTimeoutSec} 秒，逾時自動使用最便宜的攻擊招式。</li>
          <li>斷線 {RULES.reconnectGraceSec} 秒內重新連線可繼續，逾時該隊判負。</li>
        </ul>
      </div>
    </div>
  );
}

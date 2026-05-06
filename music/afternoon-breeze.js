// Title: 微風輕撫的午後 (Afternoon Breeze)
// Vibe: 開心、放鬆、明亮
stack(
  // 1. 溫暖的陽光底色：用平緩的 Sine 波吹奏大七和弦 (開心且高級)
  n("c3:maj7 ~ f3:maj7 ~").s("sine")
    .lpf(600).room(0.8).gain(0.8).slow(2),

  // 2. 輕快的鋼琴主旋律：跳躍的音符模擬風的軌跡
  n("c4 [e4 g4] ~ a4 [c5 d5] ~").s("sawtooth").lpf(800)
    .jux(rev)          // 左右聲道交錯，製造風從耳邊吹過的立體感
    .delay(0.3).room(0.6).gain(0.8),

  // 3. 隨機的清脆風鈴：增添午後的愜意感
  n("c6 e6 g6 a6").s("triangle").choose()
    .gain(0.2).delay(0.6).room(0.9)
    .degradeBy(0.6),   // 60% 機率不發聲，讓鈴聲充滿不經意的隨機感

  // 4. 極簡的白噪音節奏：像微風吹過樹葉的沙沙作響
  s("~ hh ~ [hh hh]").gain(0.3).lpf(3000)
).cpm(85) // 85 是一個非常適合喝咖啡、放空的心跳速度
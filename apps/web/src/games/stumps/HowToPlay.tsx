import { useEffect, useRef } from 'preact/hooks';
import { drawBurrow, drawForestCard, drawGround, drawPile, drawStump, fruitCanvas } from '../../art/stumps.js';
import { Sprite } from '../board/Seat';
import { Modal } from '../kit';

const BAG_ITEMS: [number, string, number][] = [
  [0, 'แอปเปิ้ล', 18],
  [1, 'โอ๊ก', 18],
  [2, 'พลัม', 18],
  [3, 'ลูกสนทอง', 6],
];

const BURROW_STAGES: [number, string, string][] = [
  [0, 'ระดับ 0', 'ว่าง'],
  [2, 'ระดับ 1', '1–4'],
  [8, 'ระดับ 2', '5–15'],
  [20, 'ระดับ 3', '16–25'],
  [30, 'ระดับ 4', '26+'],
];

/** Small pixel-art canvas drawn with the exact helpers the live game uses. */
function MiniCanvas({
  w,
  h,
  label,
  cls,
  draw,
}: {
  w: number;
  h: number;
  label: string;
  cls?: string;
  draw: (g: CanvasRenderingContext2D) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const g = c.getContext('2d');
    if (!g) return;
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, w, h);
    draw(g);
  }, [w, h, draw]);
  return (
    <canvas
      ref={ref}
      width={w}
      height={h}
      class={`stp-howto-cv${cls ? ` ${cls}` : ''}`}
      role="img"
      aria-label={label}
    />
  );
}

/** Rules modal for ตอไม้กลางป่า (same rules as the Crossing board game). */
export function HowToPlay({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      icon="help"
      title="วิธีเล่นตอไม้กลางป่า"
      sub="กติกาเดียวกับบอร์ดเกม Crossing"
      size="md"
      sheet
      label="วิธีเล่นตอไม้กลางป่า"
    >
      <div class="stp-howto">
        <div class="stp-howto-scroll">
          <div class="stp-howto-hero">
            <MiniCanvas
              w={240}
              h={104}
              cls="stp-howto-hero-cv"
              label="ตัวอย่างฉากตอไม้กลางป่าจริงในเกม"
              draw={(g) => drawForestCard(g, 240, 104)}
            />
            <div class="stp-howto-meta">
              <span class="stp-howto-tag">เล่น 3–6 คน</span>
              <span class="stp-howto-tag">มาคนเดียวเล่นไม่ได้ (เติมบอทได้)</span>
              <span class="stp-howto-tag">ตอไม้ = คน − 1</span>
              <span class="stp-howto-tag">เริ่มเกมวางตอละ 2 ชิ้น</span>
            </div>
          </div>

          <section class="stp-howto-bag" aria-label="ผลไม้ทั้งหมด 60 ชิ้นในถุง">
            <span class="stp-howto-bag-label">ในถุง 60 ชิ้น</span>
            <div class="stp-howto-fruits">
              {BAG_ITEMS.map(([kind, label, count]) => (
                <span key={label} class="stp-howto-fruit">
                  <Sprite src={fruitCanvas(kind)} scale={1} />
                  <span>{label}</span>
                  <b>×{count}</b>
                </span>
              ))}
            </div>
          </section>

          <section class="stp-howto-sec">
            <h4>การนับแต้ม</h4>
            <div class="stp-howto-scores">
              <div class="stp-howto-score">
                <span class="stp-howto-combo">
                  <Sprite src={fruitCanvas(0)} scale={1} />
                  <Sprite src={fruitCanvas(1)} scale={1} />
                  <Sprite src={fruitCanvas(2)} scale={1} />
                </span>
                <span>ครบชุด แอปเปิ้ล + โอ๊ก + พลัม</span>
                <b>5 แต้ม / ชุด</b>
              </div>
              <div class="stp-howto-score">
                <span class="stp-howto-combo">
                  <Sprite src={fruitCanvas(0)} scale={1} />
                </span>
                <span>ผลไม้ 3 ชนิดนั้นที่เหลือเป็นเศษ</span>
                <b>1 แต้ม / ชิ้น</b>
              </div>
              <div class="stp-howto-score gold">
                <span class="stp-howto-combo">
                  <Sprite src={fruitCanvas(3)} scale={1} />
                </span>
                <span>ลูกสนทอง (ใช้ตัดสินเมื่อแต้มเท่ากัน)</span>
                <b>2 แต้ม / ลูก</b>
              </div>
            </div>
            <p class="stp-howto-tie">ถ้าแต้มกับจำนวนลูกสนทองยังเท่ากัน จะชนะร่วมกัน</p>
          </section>

          <section class="stp-howto-sec">
            <h4>ทุกรอบเลือกพร้อมกันแบบลับ</h4>
            <div class="stp-howto-cards">
              <div class="stp-howto-card stump">
                <div class="stp-howto-pic" aria-hidden="true">
                  <MiniCanvas
                    w={46}
                    h={40}
                    label="ตอไม้ที่มีผลไม้วางอยู่"
                    draw={(g) => {
                      drawGround(g, 46, 40);
                      const { top } = drawStump(g, 23, 33, 11);
                      drawPile(g, top, [1, 1, 1, 1], 5);
                    }}
                  />
                </div>
                <div class="stp-howto-card-body">
                  <b>หยิบจากตอไม้</b>
                  <p>เลือกคนเดียวได้ของทั้งหมดบนตอเข้าตะกร้า ถ้ามีคนเลือกตอเดียวกันตั้งแต่ 2 คนขึ้นไป ไม่มีใครได้ ของอยู่บนตอเหมือนเดิม</p>
                </div>
              </div>

              <div class="stp-howto-card steal">
                <div class="stp-howto-pic stp-howto-pic-steal" aria-hidden="true">
                  <div class="stp-howto-mini-basket">
                    <small>ตะกร้าเพื่อน</small>
                    <span class="stp-grid">
                      {[2, 1, 0, 1].map((n, k) => (
                        <span key={BAG_ITEMS[k]![1]} class={n ? 'stp-c' : 'stp-c zero'}>
                          <Sprite src={fruitCanvas(k)} scale={1} />
                          {n}
                        </span>
                      ))}
                    </span>
                  </div>
                  <span class="stp-howto-mini-mask">โจร</span>
                </div>
                <div class="stp-howto-card-body">
                  <b>ขโมยตะกร้าเพื่อน</b>
                  <p>
                    มีโจรคนเดียวถึงจะได้ของในตะกร้าเพื่อน ณ ต้นรอบ ของที่เพื่อนเพิ่งเก็บได้รอบนี้ยังอยู่กับเขา ถ้าโจรชนกัน 2 คนขึ้นไป
                    หรือเพื่อนเก็บของเข้าโพรงรอบนี้พอดี จะไม่ได้ของ
                  </p>
                </div>
              </div>

              <div class="stp-howto-card store">
                <div class="stp-howto-pic" aria-hidden="true">
                  <MiniCanvas
                    w={56}
                    h={42}
                    label="โพรงเก็บของที่มีผลไม้"
                    draw={(g) => {
                      drawGround(g, 56, 42);
                      drawBurrow(g, 24, 34, 8, 3, true);
                    }}
                  />
                </div>
                <div class="stp-howto-card-body">
                  <b>เก็บเข้าโพรง</b>
                  <p>
                    ย้ายของในตะกร้า ณ ต้นรอบเข้าโพรงให้ปลอดภัยจากขโมย แต่รอบถัดไปต้องพัก 1 รอบ คนอื่นเห็นแค่ขนาดกองคร่าวๆ 0–4 ระดับ
                    ไม่รู้ชนิดหรือจำนวนจริงจนกว่าจะจบเกม
                  </p>
                </div>
              </div>
            </div>
          </section>

          <section class="stp-howto-sec stp-howto-box">
            <h4>ระดับกองในโพรง (ที่คนอื่นมองเห็น)</h4>
            <div class="stp-howto-stages">
              {BURROW_STAGES.map(([sample, label, range], idx) => (
                <figure key={label} class="stp-howto-stage">
                  <MiniCanvas
                    w={46}
                    h={40}
                    label={`โพรง${label} (${range} ชิ้น)`}
                    draw={(g) => {
                      drawGround(g, 46, 40);
                      drawBurrow(g, 23, 28, sample, 3 + idx * 5, false);
                    }}
                  />
                  <figcaption>
                    <b>{label}</b>
                    <span>{range}</span>
                  </figcaption>
                </figure>
              ))}
            </div>
          </section>

          <section class="stp-howto-sec stp-howto-box">
            <h4>ท้ายรอบและการจบเกม</h4>
            <p>หลังเปิดผล ตอที่ว่างจะเติมจากถุง 2 ชิ้น ตอที่ยังมีของเติม 1 ชิ้น ถ้าของในถุงไม่พอจะสุ่มแบ่งให้ตอที่ได้</p>
            <p>เมื่อของชิ้นสุดท้ายออกจากถุง จะเล่นต่ออีก 1 รอบเป็นรอบสุดท้าย แล้วนับแต้มรวมจากตะกร้ากับโพรง</p>
          </section>
        </div>

        <div class="stp-howto-acts">
          <button type="button" class="btn stp-howto-btn" onClick={onClose}>
            เข้าใจแล้ว
          </button>
        </div>
      </div>
    </Modal>
  );
}

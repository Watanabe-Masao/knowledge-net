// まとまりの関係図のデータ（src/relationMap.ts。stats2-course #235）。
// 確かめる対象：画面が作るもの（定義書 7）のうち、取り違えると関係の意味が変わる2つ：たたむ語と受け継ぎ。
// 想定する故障：
//   - ほかのまとまりでも使う語をたたむ（部品のように見せてしまう）。1つのまとまりだけの材料を共通の基礎の語に出す。
//   - 受け継ぎで、子が自分でも持つ材料を2回出す。
//   - まとまりの語の数・並びが崩れる。横のつながりに学ぶ順（前提）が混ざる。
// 見つけ方：見本（教材が確率分布を関係図に移して公開したデータの写し）で、手で数えた答えと照らす。
//   たたむ：階乗はポアソン分布（待つ）だけ、確率・期待値・標本空間は「分布のしくみ」の語だけ → それぞれのまとまりにたたむ。
//   組合せは2つ以上のまとまりで使う → 共通の基礎の語。（2026-11-10、M7 で見本を v1 の固定から公開中の v2 に替え、数え直した）
//   受け継ぎ：二項分布（確率分布の一種）に親の材料（確率変数・確率）が出て、自分でも持つ材料は重ねない。
// 既存との違い：data.test.ts は型と読み込み。ここは関係図の計算。
// 検出の確かめ（2026-11-06）：たたむ条件を「1つ以上のまとまり」にすると、組合せがたたまれて落ちることを見た
import { describe, expect, it } from "vitest";
import { merge } from "../../src/data";
import {
  CV,
  KMIN,
  type LineBadge,
  categoryMap,
  fitPick,
  layoutCategory,
  lineBadges,
  termLinks,
  crossings,
  roundedPath,
} from "../../src/relationMap";
import { sampleV2 } from "../support/sample";

const T = (x: string) => `stats2:TERM-${x}`;
const net = (edit?: (d: { relations: unknown[] }) => void) => {
  const d = sampleV2(); // 公開中の見本（⑤ の種類。M7 で v1 の見本から替えた。stats2-course #267）
  edit?.(d);
  const r = merge([{ id: "stats2", data: d }]);
  expect(r.errors).toEqual([]);
  return r.net;
};

// 「分布のしくみ」の語の数。5語に、教材が足す〈同時分布〉（stats2-course issue 1033）が見本にあれば1つ増える。
// 教材の PR は、公開前のデータを見本に入れてこのテストを走らせるので、足す前と後の両方で通るようにする。
// 〈同時分布〉の入った見本に替えたら、6 に固定して外す
const SHIKUMI = (sampleV2() as { concepts: { id: string }[] }).concepts.some((c) => c.id === T("joint")) ? 6 : 5;

describe("まとまりの関係図", () => {
  it("確率分布：4つのまとまりに分け、たたむ語と共通の基礎の語を分ける", () => {
    const m = categoryMap(net(), "確率分布");
    expect(m.groups.map((g) => [g.name, g.terms.length])).toEqual([
      ["分布のしくみ", SHIKUMI],
      ["くり返して数える", 3],
      ["待つ・まれに起こる", 3],
      ["連続の分布", 4],
    ]);
    expect(m.rest).toEqual([]);
    const folded = Object.fromEntries(m.groups.map((g) => [g.name, g.folded]));
    expect(folded["待つ・まれに起こる"]).toEqual([T("fact")]);
    // 確率・期待値・標本空間は、確率変数・共分散など「分布のしくみ」の語だけの材料（⑤ で二項分布の材料は組合せだけになった。M5）
    expect(new Set(folded["分布のしくみ"])).toEqual(new Set([T("prob"), T("expect"), T("sample-space")]));
    expect(folded["くり返して数える"]).toEqual([]);
    expect(m.shared).toEqual([T("comb")]); // 組合せは二項分布・超幾何分布・負の二項分布（2つのまとまり）で使う
  });

  it("語のつながり：材料・これを材料にする語・横のつながり（学ぶ順は出さない）", () => {
    const n = net();
    const b = termLinks(n, T("binom"));
    expect(b.materials).toEqual([T("comb")]);
    expect(b.lateral.map((x) => x.rel.type)).not.toContain("前提知識");
    expect(b.lateral.map((x) => x.other)).toEqual(expect.arrayContaining([T("poisson"), T("geom"), T("hyper")]));
    // 確率密度関数は確率分布を定義に使う（stats2-course #245 で向きを直した）。連続の分布は確率密度関数を定義に使う
    expect(termLinks(n, T("pdf")).usedBy).toEqual(expect.arrayContaining([T("normal"), T("uniform"), T("expo")]));
    expect(termLinks(n, T("pdf")).materials).toContain(T("dist"));
  });

  it("受け継ぎ：一種の親の材料は、自分にないものだけを出す", () => {
    // 二項分布は確率分布の一種（⑤）。確率分布の材料（確率変数・確率）を受け継ぎとして出す
    const b = termLinks(net(), T("binom"));
    expect(b.parent).toBe(T("dist"));
    expect(new Set(b.inherited)).toEqual(new Set([T("rv"), T("prob")]));
    expect(termLinks(net(), T("dist")).children).toContain(T("binom"));
    // 自分でも確率を材料に持つと、確率は受け継ぎに重ねない（見本だけの関係を足す）
    const n = net((d) =>
      d.relations.push({
        id: "stats2:REL-test-def",
        from: T("prob"),
        to: T("binom"),
        type: "定める",
        description: "見本だけの関係",
        units: [],
        version: 1,
      }),
    );
    expect(termLinks(n, T("binom")).inherited).toEqual([T("rv")]);
  });

  // 確かめる対象：分類のキャンバスの並びと線（layoutCategory）。線が語の縁から縁へ、直線と直角だけで引かれること。
  // 想定する故障：線の端が語の縁から外れる（語の中・何もない所で止まる）・斜めの線・同じ2語に線を重ねる・
  //   学ぶ順（前提）や材料を線にする・語のカードどうしが重なる。
  // 見つけ方：見本の確率分布で、全部の線の両端がその語の外枠の上にあり、どの区間も縦か横で、組が重複しないこと。
  //   二項分布 — ポアソン分布は1本（変換と対比をまとめ、主は変換）。カードの外枠どうしが重ならないこと。
  // 既存との違い：上の2つは関係図のデータ（たたむ・受け継ぎ）。ここは描く形。画面のテストは描いたあとの見え方
  // 検出の確かめ（2026-11-06）：となりの語を結ぶ線の終わりを 6px 右へずらすと、縁の確かめで落ちることを見た
  it("キャンバス：線は語の縁から縁へ、縦と横だけ。同じ2語は1本、前提・材料は線にしない", () => {
    const L = layoutCategory(net(), "確率分布");
    expect(L.groups.map((g) => g.terms.length)).toEqual([SHIKUMI, 3, 3, 4]);
    const box = new Map(L.terms.map((t) => [t.id, t]));
    const onBorder = (p: { x: number; y: number }, id: string) => {
      const b = box.get(id)!;
      const inX = p.x >= b.x - 0.5 && p.x <= b.x + b.w + 0.5,
        inY = p.y >= b.y - 0.5 && p.y <= b.y + b.h + 0.5;
      return inX && inY && [p.x - b.x, b.x + b.w - p.x, p.y - b.y, b.y + b.h - p.y].some((d) => Math.abs(d) < 0.5);
    };
    for (const e of L.edges) {
      expect(
        e.types.some((k) => k === "前提知識" || k === "定める"),
        e.id,
      ).toBe(false);
      const a = e.pts[0]!,
        z = e.pts[e.pts.length - 1]!;
      expect(
        (onBorder(a, e.from) && onBorder(z, e.to)) || (onBorder(a, e.to) && onBorder(z, e.from)),
        `${e.id} の端が語の縁にない`,
      ).toBe(true);
      e.pts.slice(1).forEach((p, i) => {
        const q = e.pts[i]!;
        expect(Math.abs(p.x - q.x) < 0.01 || Math.abs(p.y - q.y) < 0.01, `${e.id} に斜めの区間`).toBe(true);
      });
    }
    expect(new Set(L.edges.map((e) => e.id)).size).toBe(L.edges.length);
    const bp = L.edges.filter((e) => [e.from, e.to].sort().join() === [T("binom"), T("poisson")].sort().join());
    expect(bp).toHaveLength(1);
    expect(bp[0]).toMatchObject({ type: "移る", types: ["移る", "比べる"] });
    for (const a of L.terms)
      for (const b of L.terms)
        if (a !== b)
          expect(
            a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y,
            `${a.id} と ${b.id}`,
          ).toBe(true);
  });

  // 確かめる対象：線がほかの語のカードを貫かないこと（全部の分類）。
  // 想定する故障：2行目より下の語へ入る線や、下に語がある語から出る線が、列をまっすぐ縦に通ってその間の語のカードの上を走る
  //   （渡辺さん 2026-11-24 の iPhone の画像：相関・回帰で相関係数 → 回帰係数の線がダミー変数を貫いた。stats2-course #588）。
  // 見つけ方：見本の全部の分類を描き、どの線のどの区間も、端の2語以外のカードの内側（縁から 0.5px 内）に入らないこと。
  // 既存との違い：上は線の端と形（縁から縁・縦横）を確率分布だけで見る。ここは途中の区間を全分類で見る
  it("線はどの分類でも、端の2語以外のカードを貫かない", () => {
    const n = net();
    const cats = [...new Set([...n.concepts.values()].map((c) => c.category).filter(Boolean))] as string[];
    expect(cats.length).toBeGreaterThan(5);
    let checked = 0;
    for (const cat of cats) {
      const L = layoutCategory(n, cat);
      for (const e of L.edges)
        e.pts.slice(1).forEach((p, i) => {
          const q = e.pts[i]!;
          const [x1, x2] = [Math.min(p.x, q.x), Math.max(p.x, q.x)],
            [y1, y2] = [Math.min(p.y, q.y), Math.max(p.y, q.y)];
          for (const t of L.terms) {
            if (t.id === e.from || t.id === e.to) continue;
            const hit = x2 > t.x + 0.5 && x1 < t.x + t.w - 0.5 && y2 > t.y + 0.5 && y1 < t.y + t.h - 0.5;
            expect(hit, `${cat}：${e.id} の区間が ${t.id} を貫く`).toBe(false);
          }
          checked++;
        });
    }
    expect(checked).toBeGreaterThan(50);
  });

  // 確かめる対象：線の上の種類の印（lineBadges）が重ならないこと（設計書 3 のテスト「線の上の印が重なる・語や見出しに乗る」）。
  // 想定する故障：印どうしが重なって読めない・語のカードやまとまりの見出しの上に乗る（倍率で印の大きさを割るので、引くほど混む）。
  // 見つけ方：見本の全部の語を選んだ状態と、何も選ばない状態を、読める倍率の下限（0.62）・ふつう（0.8）・寄った（1.1）で、
  //   印の外枠どうし・印と語のカード・印と見出しの帯が重ならないことを確かめる（間が取れない線には置かない決まりなので、印がない線は許す）。
  // 既存との違い：画面のテストは寄り方と操作。ここは置き場所の計算だけを全部の組み合わせで速く
  // 検出の確かめ（2026-11-06）：ok() の印どうしの間の確かめを外すと、何も選ばない状態で落ちることを見た
  it("線の上の印：どの語を選んでも、印どうし・語・見出しと重ならない", () => {
    const L = layoutCategory(net(), "確率分布");
    const rect = (b: LineBadge) => ({ x0: b.x - b.half, x1: b.x + b.half, y0: b.y - b.r, y1: b.y + b.r });
    const hit = (a: { x0: number; x1: number; y0: number; y1: number }, b: typeof a) =>
      a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
    const solid = [
      ...L.terms.map((t) => ({ x0: t.x, x1: t.x + t.w, y0: t.y, y1: t.y + t.h })),
      ...L.groups.map((g) => ({ x0: g.x, x1: g.x + g.w, y0: g.y, y1: g.y + CV.head })),
    ];
    for (const k of [KMIN, 0.8, 1.1])
      for (const pick of [null, ...L.terms.map((t) => t.id)]) {
        const bs = lineBadges(L, pick, new Set(), k);
        bs.forEach((a, i) => {
          for (const s of solid) expect(hit(rect(a), s), `${pick} k=${k} 印 ${a.key} が語か見出しに乗る`).toBe(false);
          for (const b of bs.slice(i + 1))
            expect(hit(rect(a), rect(b)), `${pick} k=${k} 印 ${a.key} と ${b.key}`).toBe(false);
        });
      }
  });

  // 確かめる対象：語を選んだときの寄り方（fitPick。設計書 3「押した語の相手が、読めない倍率でしか収まらない／画面の外に残る」）。
  // 想定する故障：倍率が読める下限（0.8。名前 14px が実寸 11px）を下回る・選んだ語や同じ分類の相手・線が見える所（上の端から下の面の上まで）の外に残る。
  // 見つけ方：iPhone（390 幅）と埋め込み（360×320 の地図の高さ）を想定した広さで、見本の全部の語について、倍率が 0.62 以上で、
  //   選んだ語のカードと相手のカード・線の全部の点が見える所に入ること。入らない語は、選んだ語が見える所に残ることだけを確かめ、その組を固定する。
  // 既存との違い：画面のテストは寄る動きのあとの見え方を1語で。ここは全部の語を計算で
  // 検出の確かめ（2026-11-06）：fitAxis（ずらして収める）を外すと、390 幅で落ちることを見た
  it("寄り方：全部の語で、倍率は読める下限以上、選んだ語と相手と線が見える所に入る", () => {
    const L = layoutCategory(net(), "確率分布");
    const tight: string[] = [];
    for (const room of [
      { W: 390, H: 600, bottom: 140, k: 0.9 },
      { W: 360, H: 320, bottom: 130, k: 0.9 },
    ])
      for (const t of L.terms) {
        const v = fitPick(L, t.id, new Set(), room)!;
        expect(v.k, `${t.id} の倍率`).toBeGreaterThanOrEqual(KMIN);
        const inView = (p: { x: number; y: number }) => {
          const x = p.x * v.k + v.x,
            y = p.y * v.k + v.y;
          return x >= -0.5 && x <= room.W + 0.5 && y >= -0.5 && y <= room.H - room.bottom + 0.5;
        };
        const me = [
          { x: t.x, y: t.y },
          { x: t.x + t.w, y: t.y + t.h },
        ];
        expect(me.every(inView), `${t.id}（${room.W}×${room.H}）が見える所にない`).toBe(true);
        const pts = L.edges
          .filter((e) => e.from === t.id || e.to === t.id)
          .flatMap((e) => {
            const o = L.terms.find((x) => x.id === (e.from === t.id ? e.to : e.from))!;
            return [...e.pts, { x: o.x, y: o.y }, { x: o.x + o.w, y: o.y + o.h }];
          });
        if (!pts.every(inView)) tight.push(`${t.id}@${room.W}x${room.H}`);
      }
    // 390 幅の iPhone で、読める倍率（名前が実寸 11px）では相手と線が入りきらない語。設計書 3 では、入らない相手は見える所の縁に
    // 「↓ 名前」の札で示す（#239 の入れる順 4）。それまでは、この語の組が増えないことを見張る（増えたら並びか寄り方の誤り）
    expect(tight.filter((x) => x.endsWith("390x600")).map((x) => x.split("@")[0])).toEqual([
      T("binom"),
      T("std-normal"),
    ]); // 2026-11-10、見本を公開中の v2 に替えて数え直した（v1 の固定の見本では 二項・ポアソン・正規）
    expect(tight.length).toBeLessThanOrEqual(L.terms.length);
  });

  // 確かめる対象：線の見せ方 B（A/B。rmLine=b）の「またぎ」の点（crossings）と角の丸め（roundedPath）。
  // 想定する故障：またぎの切れ目を、線のない所や分かれ道（端で接する所）に入れる（つながっている線を切って見せる）。
  //   角を丸めたときに線の端がずれる（語の縁から外れる）。
  // 見つけ方：見本で、またぎの点が、縦の区間と横の区間の両方の内側（端でない所）にあること。丸めた道の始まりと終わりが元の端と同じで、
  //   丸めないとき（r=0）は直線だけの道になること。
  // 既存との違い：上の「線は語の縁から縁へ」は丸める前の点。ここは B の描き方
  it("線の見せ方 B：またぎは2本の線の内側の交わりだけ、丸めても端は動かない", () => {
    const L = layoutCategory(net(), "確率分布", { lane: 6 });
    const on = (x: number, y: number, pts: { x: number; y: number }[]) =>
      pts.slice(1).some((q, i) => {
        const p = pts[i]!;
        const inX = x > Math.min(p.x, q.x) + 0.4 && x < Math.max(p.x, q.x) - 0.4;
        const inY = y > Math.min(p.y, q.y) + 0.4 && y < Math.max(p.y, q.y) - 0.4;
        return (
          (Math.abs(p.y - q.y) < 0.01 && Math.abs(y - p.y) < 0.01 && inX) ||
          (Math.abs(p.x - q.x) < 0.01 && Math.abs(x - p.x) < 0.01 && inY)
        );
      });
    for (const c of crossings(L)) {
      const hits = L.edges.filter((e) => on(c.x, c.y, e.pts));
      expect(hits.length, `またぎ ${c.x},${c.y} が2本の線の内側にない`).toBeGreaterThanOrEqual(2);
      expect(hits.map((e) => e.id)).toContain(c.edge);
    }
    for (const e of L.edges) {
      const d = roundedPath(e.pts, 6);
      const a = e.pts[0]!,
        z = e.pts[e.pts.length - 1]!;
      expect(d.startsWith(`M${a.x},${a.y}`)).toBe(true);
      expect(d.endsWith(`${z.x},${z.y}`)).toBe(true);
      expect(roundedPath(e.pts, 0)).not.toContain("Q");
    }
  });
});

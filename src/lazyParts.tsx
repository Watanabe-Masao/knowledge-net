// 実験室と作業台の部品は、開くときに読む（stats2-course の包括レビュー 12/10 の ST-02・決めること ①。渡辺さん 2026-12-10）。
// 最初の読み込みに全部の実験室が入り、教科書を読むだけの人と Notion の埋め込みにも同じ重さがかかっていた。
// 読み込む間は「読み込み中…」（App の読み込みと同じ出し方）。読めなかったときは次の1手を出す（画面の原則 9）。
import { Component, lazy, Suspense, type ComponentProps, type ReactNode } from "react";
import { Muted } from "@math-lab/ui";

const ExperimentLazy = lazy(() => import("@math-lab/ui/experiment").then((m) => ({ default: m.Experiment })));
const ws = () => import("@math-lab/ui/workspace");
const WorkspaceLazy = lazy(() => ws().then((m) => ({ default: m.Workspace })));
const TableWorkspaceLazy = lazy(() => ws().then((m) => ({ default: m.TableWorkspace })));
const CurveWorkspaceLazy = lazy(() => ws().then((m) => ({ default: m.CurveWorkspace })));
const DataWorkspaceLazy = lazy(() => ws().then((m) => ({ default: m.DataWorkspace })));

class Failed extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <Muted data-testid="part-failed">部品を読み込めなかった。画面を読み込み直して、もう一度開く</Muted>
    ) : (
      this.props.children
    );
  }
}

function Part({ children }: { children: ReactNode }) {
  return (
    <Failed>
      <Suspense fallback={<Muted data-testid="part-loading">読み込み中…</Muted>}>{children}</Suspense>
    </Failed>
  );
}

type P<T> = T extends (props: infer Q) => unknown ? Q : never;
export const Experiment = (p: P<typeof import("@math-lab/ui").Experiment>) => (
  <Part>
    <ExperimentLazy {...(p as ComponentProps<typeof ExperimentLazy>)} />
  </Part>
);
export const Workspace = (p: P<typeof import("@math-lab/ui").Workspace>) => (
  <Part>
    <WorkspaceLazy {...(p as ComponentProps<typeof WorkspaceLazy>)} />
  </Part>
);
export const TableWorkspace = (p: P<typeof import("@math-lab/ui").TableWorkspace>) => (
  <Part>
    <TableWorkspaceLazy {...(p as ComponentProps<typeof TableWorkspaceLazy>)} />
  </Part>
);
export const CurveWorkspace = (p: P<typeof import("@math-lab/ui").CurveWorkspace>) => (
  <Part>
    <CurveWorkspaceLazy {...(p as ComponentProps<typeof CurveWorkspaceLazy>)} />
  </Part>
);
export const DataWorkspace = (p: P<typeof import("@math-lab/ui").DataWorkspace>) => (
  <Part>
    <DataWorkspaceLazy {...(p as ComponentProps<typeof DataWorkspaceLazy>)} />
  </Part>
);
const HandsLazy = lazy(() => import("@math-lab/ui/hands").then((m) => ({ default: m.Hands })));
export const Hands = (p: P<typeof import("@math-lab/ui/hands").Hands>) => (
  <Part>
    <HandsLazy {...(p as ComponentProps<typeof HandsLazy>)} />
  </Part>
);

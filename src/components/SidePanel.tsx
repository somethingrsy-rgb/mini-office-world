import type { ReactNode } from 'react'

/** 가로 화면 오른쪽 칸: 제목 줄 + 스크롤되는 내용 + 크게 보기(⤢) 버튼.
 *  fit: 내용 높이만큼만 차지해요(나머지 칸이 남는 공간을 써요). foldable: 제목 줄의 ▾ 버튼으로 접고 펼 수 있고, 접으면 summary만 보여요 */
export default function SidePanel({ title, onExpand, grow = 1, fit, foldable, folded, onFold, summary, children }: {
  title: string; onExpand?: () => void; grow?: number; fit?: boolean
  foldable?: boolean; folded?: boolean; onFold?: (folded: boolean) => void; summary?: string; children: ReactNode
}) {
  const style = fit ? { flex: '0 1 auto', maxHeight: '62%' } : { flexGrow: grow }
  const isFolded = !!(foldable && folded)
  return (
    <section className={`sheet glass sidepanel${isFolded ? ' folded' : ''}`} style={style}>
      <div className="sheet-head">
        <h2>{title}</h2>
        {foldable && summary && <span className="sidesum">{summary}</span>}
        {foldable && (
          <button className="x foldbtn" onClick={() => onFold?.(!isFolded)} aria-expanded={!isFolded} aria-label={`${title} ${isFolded ? '펼치기' : '접기'}`} title={isFolded ? '펼치기' : '접기'}>
            <span className="chev">▾</span>
          </button>
        )}
        {onExpand && <button className="x" onClick={onExpand} aria-label={`${title} 크게 보기`} title="크게 보기">⤢</button>}
      </div>
      {!isFolded && <div className="sheet-body">{children}</div>}
    </section>
  )
}

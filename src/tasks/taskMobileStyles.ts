export const taskEditorCss = `
.st-editor fieldset > .tp-all-day {
  display: flex;
  align-items: center;
  min-height: 44px;
}
.st-editor .st-dates input { min-width: 0; width: 100%; }
`

export const taskReviewCss = `
.st-detail .tp-review { display: grid; gap: 12px; margin-block: 2px 16px; min-width: 0; }
.tp-review-heading { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 8px; }
.tp-review-heading > span { color: #963711; background: #fff1e8; padding: 2px 8px; border-radius: 4px; font-weight: 650; }
.tp-review-heading h2 { flex-basis: 100%; }
@media (max-width: 800px) {
  .tp-review-heading h2 { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }
}
.tp-review-source { display: grid; gap: 8px; border: 1px solid #e1ded9; border-radius: 8px; background: #faf8f6; padding: 10px; }
.tp-review-file, .tp-review-link { display: grid; gap: 4px; min-width: 0; }
.tp-review-file img { display: block; width: 100%; max-height: 240px; object-fit: contain; background: white; }
.st-detail .tp-review :is(.tp-review-file a,.tp-review-link a) {
  color: #963711; text-decoration: underline; text-underline-offset: 3px;
  display: flex; align-items: center; flex-wrap: wrap; gap: 0 8px; min-height: 44px;
}
.tp-review-link label { display: flex; align-items: center; min-height: 44px; }
.st-detail .tp-review-actions { position: sticky; bottom: 12px; z-index: 5; background: white; padding: 8px 0; }
.tp-review-reason { padding-block: 8px; display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.tp-review-reason label { flex-basis: 100%; display: grid; gap: 4px; }
.tp-review-reason textarea { width: 100%; scroll-margin-block: 12px; }
@media (max-width: 800px) {
  .st-detail:has(.tp-review-actions) { padding-bottom: 78px; }
  .st-detail .tp-review-actions {
    position: fixed; inset: auto 0 env(safe-area-inset-bottom) 0; padding: 8px 12px;
    grid-template-columns: repeat(2, minmax(0, 1fr)); border-top: 1px solid #e1ded9;
  }
  .studio:has(.mobile-nav) .st-detail .tp-review-actions { bottom: calc(63px + env(safe-area-inset-bottom)); }
  .studio:has(.st-detail .tp-review[data-keyboard=true]) .mobile-nav { display: none; }
  .st-detail .tp-review[data-keyboard=true] .tp-review-actions { position: static; padding-inline: 0; }
  .st-detail:has(.tp-review[data-keyboard=false] .tp-review-actions) :is(input,textarea,button,a,summary):focus {
    scroll-margin-bottom: calc(142px + env(safe-area-inset-bottom));
  }
}
`

export const taskActivityCss = `
.st-detail .tp-detail-meta { margin-block: 10px; }
.st-detail .tp-full-title { font-weight: 650; }
.st-detail .st-row-review[data-review=changes] { color: #963711; }
.tp-detail-meta > summary, .tp-past-activity > summary { cursor: pointer; min-height: 44px; padding-block: 10px; font-weight: 650; }
.st-detail .tp-upload { display: grid; gap: 4px; justify-items: start; flex-basis: 100%; }
.st-detail .tp-upload .st-line { gap: 6px; }
`

export const taskCollectionCss = `
.st-tasks .st-board { align-items: start; }
.st-tasks .st-row-review {
  display: inline-block; margin-inline: 5px 0; color: #963711; font-weight: 650;
}
.st-tasks .st-card .st-row-review { margin-inline: 0; margin-top: 4px; }
.st-tasks .st-row-review[data-review=approved] { color: #42444b; }
`

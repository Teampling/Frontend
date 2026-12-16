export const taskEditorCss = `
.st-editor fieldset > .tp-all-day {
  display: flex;
  align-items: center;
  min-height: 44px;
}
.st-editor .st-dates input { min-width: 0; width: 100%; }
`

export const taskCollectionCss = `
.st-tasks .st-board { align-items: start; }
.st-tasks .st-row-review {
  display: inline-block; margin-inline: 5px 0; color: #963711; font-weight: 650;
}
.st-tasks .st-card .st-row-review { margin-inline: 0; margin-top: 4px; }
.st-tasks .st-row-review[data-review=approved] { color: #42444b; }
`
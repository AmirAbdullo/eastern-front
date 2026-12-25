/** Colors of what is drawn on a map by hand, with a pencil. */
export const COLOR = {
  table: '#30382f',
  grid: 'rgba(70, 66, 40, 0.3)',
  pencil: '#ffe14d',
  pencilEdge: 'rgba(38, 36, 10, 0.75)',
  outOfReach: 'rgba(35, 42, 34, 0.34)',
  focus: '#ffffff',
  freeFlag: '#4a4d45',
} as const;

export function strokePencil(ctx: CanvasRenderingContext2D, width: number): void {
  ctx.strokeStyle = COLOR.pencilEdge;
  ctx.lineWidth = width + 2.5;
  ctx.stroke();
  ctx.strokeStyle = COLOR.pencil;
  ctx.lineWidth = width;
  ctx.stroke();
}

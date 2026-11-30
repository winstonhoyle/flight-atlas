type Row = [string, string, string, ...unknown[]];

export const routeChanges: <R extends Row>(from: R[], to: R[]) => { added: R[]; lost: R[] };

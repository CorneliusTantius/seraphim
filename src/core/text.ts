/** What matters most is at the start and the end. */
export const middle = (text: string, most: number) => (text.length <= most ? text : `${text.slice(0, most / 2)}\n[… cut …]\n${text.slice(-most / 2)}`);

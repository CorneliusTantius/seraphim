/** Logins in an address, private keys, and the long random strings that keys and tokens are. */
export const SECRET = /:\/\/[^\s/:@]*:[^\s/@]+@|PRIVATE KEY|\b(sk|gh[a-z]|github_pat|glpat|xox[a-z])[-_][-\w]{8,}|\b(?=\w*\d)(?=\w*[a-z])\w{28,}\b/i;

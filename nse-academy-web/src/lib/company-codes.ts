/**
 * Some company profiles in the CMS were saved under a code the exchange does not use (or no longer uses). Their pages
 * could never line up with the price feed, so each old code is mapped to the code the feed carries. Matched by company
 * name. An old address keeps working: it redirects to the current one.
 */
export const LEGACY_CODES: Record<string, string> = {
  EAPC: "PORT", // East African Portland Cement
  ARMC: "ARM", // ARM Cement
  HBLD: "HBE", // Homeboyz Entertainment
  OLYM: "OCH", // Olympia Capital Holdings
  MUMIAS: "MSC", // Mumias Sugar
  WLMT: "WTK", // Williamson Tea Kenya
  EAAG: "EGAD", // Eaagads
  KURWITU: "KURV", // Kurwitu Ventures
  UCHUMI: "UCHM", // Uchumi Supermarkets
  NSETF: "GLD", // NewGold gold ETF
  ILAM: "LAPR", // Laptrust Imara I-REIT, formerly ILAM Fahari
  LBTI: "LAPR", // the same fund, saved twice
};

/** The code the feed uses, whatever the case or old spelling given. */
export const canonicalCode = (code: string): string => {
  const c = code.trim().toUpperCase();
  return LEGACY_CODES[c] ?? c;
};

/** Old codes that now mean `code`. */
export const legacyCodesFor = (code: string): string[] => Object.keys(LEGACY_CODES).filter((k) => LEGACY_CODES[k] === code.toUpperCase());

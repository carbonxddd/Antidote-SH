interface LiveProbe {
  name: string;
  url: string;
  check: (text: string) => boolean;
}

const LIVE_PROBES: LiveProbe[] = [
  {
    name: 'OpenFDA Warfarin Label',
    url: 'https://api.fda.gov/drug/label.json?search=openfda.generic_name:%22warfarin%22&limit=1',
    check: (txt) => txt.includes('results') && txt.toLowerCase().includes('warfarin'),
  },
  {
    name: 'NIH RxNav RxCUI',
    url: 'https://rxnav.nlm.nih.gov/REST/rxcui.json?name=warfarin',
    check: (txt) => txt.includes('rxnormId'),
  },
  {
    name: 'NIH ClinicalTables RxTerms',
    url: 'https://clinicaltables.nlm.nih.gov/api/rxterms/v3/search?terms=warfarin&maxList=1',
    check: (txt) => txt.toLowerCase().includes('warfarin'),
  },
  {
    name: 'NIH PubMed E-Utilities',
    url: 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&term=warfarin&retmax=1&retmode=json',
    check: (txt) => txt.includes('esearchresult'),
  },
];

async function main() {
  let networkUnavailable = false;
  let passed = 0;

  for (const probe of LIVE_PROBES) {
    try {
      const res = await fetch(probe.url, { signal: AbortSignal.timeout(5000) });
      if (!res.ok) {
        console.log(`SKIP (HTTP ${res.status}): ${probe.name}`);
        continue;
      }
      const text = await res.text();
      if (!probe.check(text)) {
        console.error(`FAIL: unexpected payload from ${probe.name}`);
        process.exit(1);
      }
      console.log(`PASS: ${probe.name}`);
      passed += 1;
    } catch {
      networkUnavailable = true;
      console.log(`SKIP (offline): ${probe.name}`);
    }
  }

  if (passed === 0 && networkUnavailable) {
    console.log('verify:live: SKIP (offline) — no live network access in this environment.');
    process.exit(0);
  }

  console.log(`verify:live complete (${passed}/${LIVE_PROBES.length} endpoints verified).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

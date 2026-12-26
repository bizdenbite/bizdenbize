// Prints only what failed and one line with the totals, so that Claude reads little when all is well.
export default class ShortReporter {
  failed = 0;

  passed = 0;

  onTestEnd(test, result) {
    if (result.status === 'passed') { this.passed++; return; }
    if (result.status === 'skipped') return;
    this.failed++;
    const text = (result.error?.message || result.status).replace(/\u001b\[\d+m/g, '');
    const found = [...text.matchAll(/"((?:YENİ HATA|DÜZELMİŞ)(?:[^"\\]|\\.)*)"/g)].map((m) => m[1].replace(/\\"/g, '"'));
    console.log(`✗ ${test.title}`);
    (found.length ? found : [text.split('\n').slice(0, 4).join(' ').slice(0, 400)]).forEach((x) => console.log(`    ${x}`));
  }

  onError(error) { console.log(`✗ ${(error.message || '').slice(0, 500)}`); this.failed++; }

  onEnd(result) { console.log(`${this.failed ? 'HATA VAR' : 'TAMAM'}: ${this.passed} test geçti, ${this.failed} test kaldı (${Math.round(result.duration / 1000)} sn)`); }
}

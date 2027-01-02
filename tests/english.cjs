// Run against a local server with playwright-core and Chrome.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const url = process.argv[2] || 'http://127.0.0.1:8789/';
(async () => {
  const browser = await chromium.launch({channel:'chrome'});
  try {
    const context = await browser.newContext({viewport:{width:360,height:800}});
    const p = await context.newPage(), errors = [];
    p.on('pageerror', e => errors.push(e.message));
    p.on('request', r => { if (!r.url().startsWith(url)) errors.push(r.url()); });
    p.setDefaultTimeout(4000);
    await p.goto(url+'#english-random-definition');
    assert.equal(await p.locator('[data-random-definition-option]').count(),4);
    assert.equal(await p.locator('[data-random-definition-page]').count(),1);
    const randomData = await p.evaluate(() => {
      const units = new Set(), samples = [];
      for (let i = 0; i < 500; i++) {
        const item = createRandomDefinitionQuestion();
        units.add(item.target.chapter);
        const keys = item.options.map(option => randomDefinitionKey(option.definition));
        if (item.target.type !== 'word' || item.options.length !== 4 || new Set(keys).size !== 4 || item.options.filter(option => option.isCorrect).length !== 1 || item.options.some(option => option.term === item.target.term && !option.isCorrect) || item.options.some(option => !option.isCorrect && randomDefinitionContainsTerm(item.target.term, option.definition))) {
          throw Error('invalid random definition item');
        }
        samples.push(item);
      }
      return {wordCount:ENGLISH_RANDOM_WORDS.length, units:[...units].sort((a,b)=>a-b), samples:samples.length};
    });
    assert.equal(randomData.wordCount,144);
    assert.deepEqual(randomData.units,[1,2,3,4,5]);
    assert.equal(randomData.samples,500);
    const firstRandomTarget = await p.locator('[data-random-target]').textContent();
    await p.locator('[data-random-definition-option]').first().click();
    assert.equal(await p.locator('.random-definition-answer').count(),1);
    assert.equal(await p.locator('[data-random-definition-option]').count(),4);
    assert.equal(await p.locator('[data-random-definition-option]:disabled').count(),4);
    assert.match(await p.innerText('.random-definition-answer'),/正确解释/);
    await p.click('[data-action="random-definition-next"]');
    assert.equal(await p.locator('.random-definition-answer').count(),0);
    assert.notEqual(await p.locator('[data-random-target]').textContent(),firstRandomTarget);
    for(const width of [390,320]) {
      await p.setViewportSize({width,height:800});
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'random definition overflow '+width);
      assert.equal(await p.locator('[data-random-definition-option]').count(),4);
    }
    await p.locator('[data-action="back-english-random-definition"]').first().click();
    assert.equal(new URL(p.url()).hash,'#english');
    assert.equal(await p.locator('[data-action="english-random-definition"]').count(),1);
    await p.goto(url+'#english-practice');
    assert.equal(await p.locator('[data-unit]').count(),4);
    assert.deepEqual(await p.evaluate(() => ENGLISH_PRACTICE.map(u => [
      u.reading.map(q=>q.answer).join(''), u.cloze.answers.join(''), u.bank.length
    ])), [['CAAAC','LGDAKNBIOM',25],['DBDDA','GBOAMEKIDF',20],['CADCA','BNHAEDKCMG',25],['DBBDD','HENGALIJFC',15]]);
    assert.match(await p.innerText('.workbook'),/4 个单元，共 180 小题 · 另有写作 3 题/);
    await p.setViewportSize({width:1440,height:900});
    assert.deepEqual(await p.locator('.chapter-card').evaluateAll(els=>[
      new Set(els.map(e=>e.offsetLeft)).size,new Set(els.map(e=>e.offsetTop)).size
    ]),[2,2]);
    await p.click('[data-unit="1"]');
    for(const width of [390,320]) {
      await p.setViewportSize({width,height:800});
      const grid=await p.locator('[data-group]').evaluateAll(els=>[
        els.length,new Set(els.map(e=>e.offsetLeft)).size,new Set(els.map(e=>e.offsetTop)).size,
        els.every(e=>getComputedStyle(e).whiteSpace==='nowrap' && e.scrollWidth<=e.clientWidth)
      ]);
      assert.deepEqual(grid,[6,3,2,true]);
    }
    await p.click('[data-group="drill"]');
    await p.evaluate(()=>{
      window.calls=[];
      speechSynthesis.speak=u=>calls.push(u.text);
    });
    const speak=p.locator('.word-bank button').first();
    await speak.focus();
    await p.waitForFunction(()=>scrollY===0);
    await speak.press('Space');
    assert.deepEqual(await p.evaluate(()=>[calls,scrollY,checkedCount(ENGLISH_PRACTICE[0],'drill')]),[['truly'],0,0]);
    await p.click('[data-unit="0"]');
    console.log('Desktop 2x2, mobile 3x2 at 390/320, keyboard speech OK');
    console.log('Writing',await p.evaluate(() => WRITING_PROMPTS.map(w => wordCount(w.answer))));
    await p.evaluate(() => {
      const check = (ok,msg) => { if(!ok) throw Error(msg); };
      for(const [i,w] of WRITING_PROMPTS.entries()) {
        check(wordCount(w.answer)>=120 && wordCount(w.answer)<=180 && !$app.innerText.includes(w.answer),w.title);
      }
      for(const u of ENGLISH_PRACTICE) {
        document.querySelector('[data-unit="'+u.unit+'"]').click();
        for(const [group] of bookSections(u)) {
          document.querySelector('[data-group="'+group+'"]').click();
          const rows = [...document.querySelectorAll('[data-book]')];
          check(rows.length === ({reading:5,drill:10,extra:10,rewrite:5,translation:5,cloze:1})[group],group);
          check(document.documentElement.scrollWidth<=innerWidth,group+' overflow '+u.unit);
          check(!document.querySelector('.book-answer'),group);
          if(group==='reading') check($app.innerText.includes('配合本单元精读课文作答'),'reading');
          const match=u.unit===4 && group==='extra';
          const words=match ? u.extra.map(q=>q.q) : group==='cloze' ? u.cloze.bank :
            ['drill','extra'].includes(group) ? u.bank : [];
          const buttons=[...document.querySelectorAll('.workbook [data-speak]')];
          check(words.length===buttons.length,'speech count');
          if(match) check(!$app.querySelector('.word-bank') && $app.querySelectorAll('ol li').length===10,'match bank');
          const state=()=>JSON.stringify([book,scrollY,...[...$app.querySelectorAll('[data-field]')].map(e=>[e.value,e.checked])]);
          const before=state();
          buttons.forEach((btn,i)=>{
            check(btn.textContent.includes(words[i]) && btn.tagName==='BUTTON','visible word');
            btn.click();
            check(calls.at(-1)===words[i] && state()===before,'audio only '+words[i]);
          });
          if(group==='rewrite') check($app.textContent.includes(u.model),'model');
          if(group==='cloze') {
            const c=u.cloze, fields=[...document.querySelectorAll('.passage select')];
            check(fields.length===10 && c.bank.length===15 && new Set(c.answers).size===10,'cloze');
            fields.forEach((el,i)=>{el.value=c.answers[i];el.dispatchEvent(new Event('input',{bubbles:true}));});
            rows[0].querySelector('[data-check]').click();
            const answers=[...document.querySelectorAll('.book-answer p')];
            c.answers.forEach((k,i)=>check(answers[i].textContent.includes('✓ · '+k+'. '+c.bank[k.charCodeAt(0)-65]) && answers[i].textContent.includes(c.why[i]),k));
            document.querySelector('[data-redo]').click();
            continue;
          }
          rows.forEach((row,i)=>{
            const q=u[group][i], id=row.dataset.book;
            check(row.textContent.includes(q.q.replaceAll('**','')) && !!q.why,id);
            if(group==='drill') check(q.q.match(/___/g).length===q.answers.length,id);
            if(group==='extra' && u.extraType==='replace') check(row.querySelector('em'),id);
            const expected = q.options ? q.options[q.answer.charCodeAt(0)-65] :
              group==='extra' && u.unit===4 ? u.matchOptions['dfbhgcejai'.charCodeAt(i)-97] : q.answer || q.answers[0][0];
            row.querySelector('[data-check]').click();
            const result=document.querySelector('[data-book="'+id+'"] .book-answer').textContent;
            check(expected && result.includes(expected) && result.includes(q.why) && !result.includes('undefined'),id);
          });
        }
        document.querySelector('[data-unit="0"]').click();
      }
    });
    assert.equal(await p.evaluate(()=>calls.length-1),225);
    await p.evaluate(()=>{
      const [one,,three,four]=ENGLISH_PRACTICE;
      if(!one.extra[5].q.includes('has **got**') || one.extra[5].answers[0][0]!=='gained' ||
        !one.extra[5].why.includes('has gained') || three.cloze.text.includes('prodcasts') ||
        !three.cloze.why[6].includes('prodcasts') || !one.translation[4].why.includes('遮挡') ||
        !four.rewrite[1].why.includes('遮挡')) throw Error('editorial checks');
    });
    assert.match(await p.innerText('.chapter-card:first-child'),/已核对 35 .*45/);
    assert.doesNotMatch(await p.innerText('.workbook'),/已作答/);
    console.log('180 mappings, 24 groups, 225 audio buttons, checked progress OK');
    await p.locator('[data-writing="0"]').fill("I'm testing a draft.");
    await p.locator('[data-unit="1"]').click();
    await p.locator('[data-group="drill"]').click();
    await p.locator('[data-book="1-drill-1"] [data-field="1"]').fill("with");
    await p.reload();
    assert.equal(await p.innerText('[data-group="drill"] span'),'9/10');
    assert.equal(await p.locator('[data-book="1-drill-1"] [data-field="1"]').inputValue(),"with");
    await p.locator('[data-unit="0"]').click();
    assert.equal(await p.locator('[data-writing="0"]').inputValue(),"I'm testing a draft.");
    await p.locator('summary').first().click();
    assert.equal(await p.locator('details p').first().textContent(),await p.evaluate(()=>WRITING_PROMPTS[0].answer));
    await p.locator('[data-action="back-english-practice"]').click();
    assert.equal(await p.locator('[data-action="speech-stop"]').count(),0);
    await p.selectOption('.speech-rate select','0.8');
    await p.reload();
    assert.equal(await p.inputValue('.speech-rate select'),'0.8');
    console.log('Draft, essay, rate reload OK');
    console.log(await p.evaluate(() => {
      const check=(ok,msg)=>{if(!ok)throw Error(msg);};
      check(ALL.length===168 && QUESTION_MAP.size===168,'total');
      const last=DATA.chapters[4].questions;
      check(last.filter(q=>q.page===111).length===20 && last.filter(q=>q.page===112 && q.type==='word').length===13 && last.filter(q=>q.type==='phrase').length===8,'p111–112');
      const spoken=[];
      speechSynthesis.speak=u=>spoken.push([u.text,u.rate]);
      for(const ch of DATA.chapters) {
        startPractice(ch.id);
        for(const mode of ['zh','both','en']) {
          changeDrill(mode);
          for(const [i,q] of ch.questions.entries()) {
            ui.session.index=i; render();
            const prompt=document.querySelector('.question-text').textContent;
            const btn=document.querySelector('[data-speak]');
            check(!document.querySelector('.answer-panel') && document.querySelectorAll('.blank-input').length===drills[mode][2].length,q.term);
            if(mode==='zh') {
              btn.click();
              check(spoken.at(-1)[0]===q.term && Math.abs(spoken.at(-1)[1]-0.8)<1e-6,q.term);
            } else {
              check(!btn && !new RegExp('\\b'+q.term+'\\b','i').test(prompt) && /[a-z]/i.test(q.analysis),q.term+' '+prompt);
            }
            check(englishMatches(q,q.term) && chineseMatches(q,q.meaning),q.term);
          }
        }
      }
      const synonyms = {
        'become critical of':['开始对……持批评态度','变得至关重要','变得挑剔'],
        diligent:['勤奋的'], expenditure:['支出'], braise:['红烧','炖'], lunar:['农历的'],
        'scare away':['把……吓走','吓跑'], viewership:['收看人数'], ban:['禁止令']
      };
      for(const [term,variants] of Object.entries(synonyms)) {
        const q=last.find(x=>x.term===term);
        check(variants.every(v=>chineseMatches(q,v) && !chineseMatches(q,v+'错误')),term);
      }
      check(!chineseMatches(last.find(q=>q.term==='diligent'),'勤'),'partial');
      check(last.find(q=>q.term==='dispel').meaning.includes('尤指感觉或信仰') &&
        last.find(q=>q.term==='emerge').meaning.includes('从隐藏处或暗处'),'gloss');
      const critical=last.find(q=>q.term==='become critical of');
      goTo(last.indexOf(critical));
      changeDrill('en');
      check($app.innerText.includes('开始对……持批评态度') && !$app.innerText.includes('变得至关重要'),'critical prompt');
      document.querySelector('.blank-input').value=critical.term;
      submitCurrent();
      check($app.innerText.includes('变得至关重要') && $app.querySelectorAll('[data-speak]').length===1,'critical note');
      changeDrill('both');
      check(!$app.querySelector('[data-speak]') && !$app.innerText.includes(critical.term),'track leak');
      goTo(last.findIndex(q=>q.term==='kick off'));
      changeDrill('zh');
      document.querySelector('.blank-input').value='开始';
      submitCurrent();
      check($app.innerText.includes('口语') && $app.querySelectorAll('[data-speak]').length===1,'kick off');
      switchMode('read');
      check($app.querySelectorAll('[data-speak]').length===1,'duplicate');
      switchMode('quiz');
      return '168 x 3 prompts, speech calls '+spoken.length;
    }));
    await p.selectOption('.speech-rate select','1');
    await p.reload();
    assert.equal(await p.inputValue('.speech-rate select'),'1');
    assert.deepEqual(await p.evaluate(()=>[ui.session.chapter,currentQuestion().term,hasResult(currentQuestion()),db.stats[currentQuestion().id].correct]),[5,'kick off',true,1]);
    console.log('Saved vocabulary session, synonyms and revealed notes OK');
    await p.click('[data-action="resume"]');
    await p.click('[data-drill="both"]');
    const blanks=p.locator('.blank-input');
    assert.deepEqual(await blanks.evaluateAll(inputs=>inputs.map(el=>[el.labels[0].textContent,el.placeholder,el.enterKeyHint])),
      [['英文','拼写完整英文','next'],['中文','填写任一中文义项','done']]);
    await blanks.first().fill('kick off');
    await blanks.first().press('Enter');
    assert.equal(await p.locator('.blank-input:focus').getAttribute('id'),'blank-1');
    await p.keyboard.insertText('开始');
    assert.deepEqual(await p.evaluate(()=>ui.session.answers[currentQuestion().id]),['开始','kick off']);
    await p.reload();
    await p.click('[data-action="resume"]');
    assert.deepEqual(await blanks.evaluateAll(inputs=>inputs.map(el=>el.value)),['kick off','开始']);
    await blanks.last().press('Enter');
    assert.equal(await p.innerText('.answer-feedback span'),'回答正确');
    console.log('English-first fields, Enter, draft reload and grading OK');
    await p.click('[data-action="navigate"][data-view="home"]:visible');
    await p.click('[data-action="english-practice"]');
    assert.deepEqual(await p.evaluate(()=>{
      const counts=[];
      for(const course of COURSES.slice(0,6)) {
        switchCourse(course.id);
        if(location.hash) throw Error('hash');
        counts.push(ALL.length);
        startPractice(DATA.chapters[0].id);
        const q=currentQuestion();
        if(q.type==='single'||q.type==='judge')chooseOption(q.type==='single'?q.answer[0]:q.answer);
        else gradeCurrent(q.answer,true);
        if(!hasResult(q))throw Error(course.id);
        ui.view='history';render();
      }
      return counts.sort((a,b)=>a-b);
    }),[141,171,202,372,476,476]);
    await p.evaluate(()=>{
      for(const course of COURSES.slice(0,6)) {
        switchCourse(course.id);
        if(!hasResult(currentQuestion()) || !db.stats[currentQuestion().id].attempts) throw Error('lost progress '+course.id);
      }
    });
    const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8').replace(/\r\n/g,'\n');
    await p.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
    await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
    const cached=await p.evaluate(async()=>{
      const registration=await navigator.serviceWorker.ready;
      const cache=await caches.open('xq-quiz-offline-v1');
      const response=await cache.match(registration.scope);
      if(!response?.ok) throw Error('Missing cached home page');
      return response.text();
    });
    assert.ok(cached.replace(/\r\n/g,'\n')===html,'Cached HTML differs from current index.html');
    const offlineDocument=async response=>{
      assert.ok(response?.ok() && response.fromServiceWorker(),'Expected offline Service Worker response');
      assert.ok((await response.text()).replace(/\r\n/g,'\n')===html,'Unexpected offline document');
    };
    await context.setOffline(true);
    await offlineDocument(await p.reload());
    assert.equal(await p.evaluate(()=>activeCourseId),'art');
    // A departing tab can write the old course after the hash has changed
    // but before the new hashchange handler has run.
    await p.evaluate(()=>{
      location.hash='english-practice';
      dispatchEvent(new StorageEvent('storage',{key:STORE_KEY,newValue:localStorage.getItem(STORE_KEY)}));
    });
    await p.waitForSelector('.workbook');
    assert.equal(new URL(p.url()).hash,'#english-practice');
    await p.click('[data-action="navigate"][data-view="home"]:visible');
    assert.equal(new URL(p.url()).hash,'#english');
    await p.evaluate(()=>switchCourse('art'));
    await offlineDocument(await p.reload());
    await p.goto(url+'#english-practice');
    await p.waitForSelector('.workbook');
    await p.click('[data-unit="1"]');
    await p.click('[data-group="cloze"]');
    await p.locator('.passage select').first().selectOption('L');
    await offlineDocument(await p.reload());
    assert.equal(await p.locator('.passage select').first().inputValue(),'L');
    const tab=await context.newPage();
    tab.setDefaultTimeout(4000);
    await offlineDocument(await tab.goto(url+'#english-practice'));
    assert.equal(await tab.locator('.passage select').first().inputValue(),'L');
    await tab.click('[data-unit="0"]');
    assert.equal(await tab.locator('[data-writing="0"]').inputValue(),"I'm testing a draft.");
    console.log('Current cached HTML, storage/hash race, offline cross-course, new tab and drafts OK');
    assert.deepEqual(errors,[]);
    console.log('Six courses, hash switch, offline reload OK');
  } finally { await browser.close(); }
})();

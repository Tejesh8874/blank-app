const panel = document.querySelector('#panel');
const notice = document.querySelector('#notice');
const role = document.querySelector('#role');
const recognitionAPI = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition;
let language = 'en-IN';
let staff = false;
let details = {};
let view = 0;
let epoch = 0;
let releaseRecorder = () => {};

function escapeHTML(value) {
  const node = document.createElement('span');
  node.textContent = value ?? '';
  return node.innerHTML.replaceAll('"','&quot;');
}
function say(message) {
  if (!window.speechSynthesis) return;
  speechSynthesis.cancel();
  const voice = new SpeechSynthesisUtterance(message);
  voice.lang = language;
  speechSynthesis.speak(voice);
}
function stopAudio() {
  if (recognition) {
    recognition.onresult = null;
    recognition.abort();
    recognition = null;
  }
  window.speechSynthesis?.cancel();
}
function screen(html) {
  epoch++;
  releaseRecorder();
  releaseRecorder = () => {};
  stopAudio();
  notice.textContent = '';
  panel.innerHTML = html;
}
async function api(path, values) {
  const options = values === undefined ? {} : {
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify(values)
  };
  const res = await fetch(path, options);
  const data = await res.json();
  if (!res.ok) throw Error(data.error || 'Please try again.');
  return data;
}
function button(id, action) {
  const node = document.getElementById(id);
  node.onclick = async () => {
    node.disabled = true;
    try { await action(); }
    catch (error) { notice.textContent = error.message; }
    finally { node.disabled = false; }
  };
}
function listen(field) {
  stopAudio();
  if (!recognitionAPI) {
    notice.textContent = 'Microphone recognition unavailable. Dictate with your keyboard or Wispr Flow, or type below.';
    field.focus();
    return;
  }
  const session = new recognitionAPI();
  recognition = session;
  const active = epoch;
  session.lang = language;
  session.interimResults = false;
  session.maxAlternatives = 1;
  session.onstart = () => {
    if (active === epoch) notice.textContent = 'Listening… Speak one short phrase.';
  };
  session.onresult = event => {
    const result = event.results[0][0];
    field.value = result.transcript;
    notice.textContent = result.confidence > 0 && result.confidence < .65
      ? 'Unclear audio. Check this phrase or record just this answer again.'
      : 'Check what we heard. You can edit or speak again.';
  };
  session.onerror = () => {
    if (active === epoch) notice.textContent = 'Could not hear that clearly. Retry, dictate externally, or type.';
  };
  session.onend = () => {
    if (recognition === session) recognition = null;
    if (active === epoch && notice.textContent.startsWith('Listening')) notice.textContent = 'No phrase captured. Try again.';
  };
  session.start();
}
const questions = [
  ['What did you lose?', 'क्या खो गया?', 'For this demo, describe an umbrella, bag or bottle.', 'description'],
  ['How would you recognise it?', 'आप इसे कैसे पहचानेंगे?', 'Describe a detail someone would have to look closely to see.', 'mark']
];
function microphoneControls() {
  return '<div class="controls"><button id="mic">● Speak</button><select aria-label="Speech language" id="lang"><option value="en-IN">English / Hinglish</option><option value="hi-IN">हिन्दी / Hinglish</option></select><button id="repeat">Hear question</button></div>';
}
function bindMic(field, prompt) {
  const lang = document.getElementById('lang');
  lang.value = language;
  lang.onchange = () => { language = lang.value; stopAudio(); };
  button('mic', () => listen(field));
  button('repeat', () => say(prompt()));
}
function passenger(step) {
  if (step === undefined) return voiceHome();
  view = step;
  const [en,hi,help,key] = questions[step];
  screen('<small class="meta">PASSENGER CLAIM · '+(step+1)+' OF 3</small><h2>'+en+'</h2><p>'+hi+'</p><p>'+help+'</p>'+microphoneControls()+
    '<label for="answer">Your answer</label><textarea id="answer"></textarea><div class="controls">'+
    (step ? '<button id="back">Back</button>' : '')+'<button class="primary" id="next">Continue →</button></div>');
  const field = document.getElementById('answer');
  field.value = details[key] || '';
  bindMic(field, () => language === 'hi-IN' ? hi : en);
  if (step) button('back', () => { details[key]=field.value; passenger(0); });
  button('next', () => {
    if (!field.value.trim()) throw Error('Speak or type an answer before continuing.');
    details[key] = field.value.trim();
    if (step === 0) {
      passenger(1);
      say(questions[1][language === 'hi-IN' ? 1 : 0]);
    } else review();
  });
}
function voiceHome() {
  screen('<small class="meta">PASSENGER CLAIM</small><h2>Tell us what you lost.</h2><p>Describe the item, where you left it and one detail you would recognise. Use any language your counter attendant understands.</p><p>अपनी चीज़ की पहचान अपनी आवाज़ में बताइए।</p><button class="primary" id="record">● Record my report</button><p>Up to 30 seconds. Listen back before sharing with staff.</p><button id="form">Use guided dictation or text</button>');
  button('form', () => passenger(0));
  button('record', recordReport);
}
async function recordReport() {
  const current = epoch;
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)
    throw Error('Microphone recording needs localhost or HTTPS and a supported browser. Try guided dictation or text.');
  const stream = await navigator.mediaDevices.getUserMedia({audio:true});
  const close = () => stream.getTracks().forEach(track => track.stop());
  if (current !== epoch) { close(); return; }
  const preferred = ['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'].find(type => MediaRecorder.isTypeSupported(type));
  if (!preferred) { close(); throw Error('Recording format unavailable. Use guided dictation or text.'); }
  let recorder;
  try { recorder = new MediaRecorder(stream,{mimeType:preferred,audioBitsPerSecond:48000}); }
  catch (error) { close(); throw error; }
  screen('<small class="meta">MICROPHONE ON</small><h2>Listening to your report</h2><p>What did you lose? How would you recognise it?</p><p id="seconds" role="timer">0 / 30 seconds</p><button class="primary" id="stop">Finish recording</button> <button id="discard">Discard</button>');
  const active = epoch;
  const chunks = [];
  const start = Date.now();
  const timer = setInterval(() => {
    const elapsed = Math.floor((Date.now()-start)/1000);
    document.getElementById('seconds').textContent = elapsed+' / 30 seconds';
    if (elapsed >= 30 && recorder.state==='recording') recorder.stop();
  },200);
  releaseRecorder = () => {
    clearInterval(timer);
    if (recorder.state==='recording') recorder.stop();
    close();
  };
  recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
  recorder.onstop = () => {
    close();
    clearInterval(timer);
    if (epoch !== active) return;
    const audio = new Blob(chunks,{type:preferred.split(';')[0]});
    if (audio.size < 101) { voiceHome(); notice.textContent='No audio captured. Please retry.'; return; }
    reviewVoice(audio);
  };
  recorder.onerror = () => { if (epoch===active) { voiceHome(); notice.textContent='Recording interrupted. Try again.'; } };
  button('stop', () => { if(recorder.state==='recording') recorder.stop(); });
  button('discard',voiceHome);
  try { recorder.start(); } catch(error) { voiceHome(); throw error; }
}
function reviewVoice(audio) {
  screen('<small class="meta">PRIVATE PREVIEW</small><h2>Hear your report</h2><audio id="preview" controls></audio><p>Send this recording to the depot attendant for a personal check.</p><div class="controls"><button class="primary" id="sendVoice">Send to counter</button><button id="redo">Record again</button><button id="voiceOK">Confirm by voice</button></div>');
  const url = URL.createObjectURL(audio);
  document.getElementById('preview').src = url;
  releaseRecorder = () => URL.revokeObjectURL(url);
  button('redo', recordReport);
  button('voiceOK', () => {
    if (!recognitionAPI) throw Error('Spoken confirmation is unavailable here. Choose Send to counter.');
    stopAudio();
    const session = new recognitionAPI();
    recognition = session;
    session.lang = language;
    notice.textContent = 'Say “send” or “भेजो” to share the recording.';
    session.onerror = () => { if(recognition===session) notice.textContent='Could not recognise confirmation. Retry or select Send to counter.'; };
    session.onresult = event => {
      const answer = event.results[0][0].transcript.trim().toLowerCase().replace(/[.।!?]+$/,'');
      if (['send','send it','bhejo','भेजो'].includes(answer)) document.getElementById('sendVoice')?.click();
      else notice.textContent='Recording still private. Say “send” or choose Send to counter.';
    };
    session.start();
  });
  button('sendVoice',async () => {
    const active = epoch;
    const res = await fetch('/voice-claim',{method:'POST',headers:{'Content-Type':audio.type},body:audio});
    const data = await res.json();
    if (!res.ok) throw Error(data.error || 'Please try again.');
    if (active!==epoch) return;
    screen('<small class="meta">CLAIM RECEIPT</small><h2>Your voice reached the counter.</h2><p>Give staff this reference. They will listen to your report and check the item with you.</p><code>'+escapeHTML(data.ref)+'</code><p><button id="again">Start another claim</button></p>');
    say('Report saved. Your reference is '+data.ref.split('').join(' '));
    button('again', voiceHome);
  });
}
function review() {
  screen('<small class="meta">PASSENGER CLAIM · 3 OF 3</small><h2>Check your report</h2><article><small>LOST ITEM</small><p>'+escapeHTML(details.description)+'</p></article><article><small>YOUR IDENTIFYING DETAIL</small><p>'+escapeHTML(details.mark)+'</p></article><div class="controls"><button id="edit">Edit answers</button><button id="read">Read back</button><button class="primary" id="save">Confirm report</button></div>');
  button('edit', () => passenger(0));
  button('read', () => say(details.description+'. '+details.mark));
  button('save', async () => {
    const active = epoch;
    const result = await api('/claim', details);
    if (epoch !== active) return;
    const matched = result.status === 'Review';
    const title = matched ? 'Possible match found' : 'Report kept open';
    const message = matched ? 'Take this reference to the counter. Staff will verify the item with you.' : 'The details did not identify a single item. Give the counter your reference for follow-up.';
    screen('<small class="meta">CLAIM RECEIPT</small><h2>'+title+'</h2><p>'+message+'</p><article><small>COUNTER REFERENCE</small><p><code>'+result.ref+'</code></p></article><button id="again">Start another claim</button>');
    say(language==='hi-IN' ? (matched?'एक सम्भावित मिलान मिला। काउंटर पर जाँच कराएँ।':'रिपोर्ट दर्ज हो गई।') : title+'. '+message);
    details = {};
    button('again', () => passenger());
  });
}
function login() {
  screen('<small class="meta">STAFF ACCESS</small><h2>Open the counter</h2><p>For this synthetic demo, use PIN <b>2703</b>.</p><label for="pin">Demo PIN</label><input id="pin" type="password" inputmode="numeric"><button class="primary" id="enter">Open staff desk</button>');
  button('enter', async () => {
    await api('/login',{pin:document.getElementById('pin').value});
    staff = true;
    role.textContent = 'Leave staff desk';
    await dashboard();
  });
}
async function dashboard() {
  const records = await api('/desk');
  screen('<small class="meta">STAFF DESK</small><h2>Counter register</h2><div class="controls"><button class="primary" id="add">Log found item</button><button id="refresh">Refresh</button></div><h3>Claims</h3><div id="claims"></div><h3>Found items</h3><div id="items"></div>');
  const claims = document.getElementById('claims');
  if (!records.claims.length) claims.textContent = 'No claims yet.';
  for (const claim of records.claims) {
    const row = document.createElement('article');
    row.innerHTML = '<small>'+escapeHTML(claim.status)+' · '+escapeHTML(claim.ref)+'</small><p>'+escapeHTML(claim.description)+' · '+escapeHTML(claim.mark)+'</p>';
    if (claim.has_audio) {
      const player = document.createElement('audio');
      player.controls = true;
      player.src = '/recordings/'+encodeURIComponent(claim.ref);
      row.append(player);
      if (claim.status==='Listen') {
        const select = document.createElement('select');
        select.setAttribute('aria-label','Candidate from inventory');
        select.add(new Option('Choose a possible item',''));
        for (const item of records.items.filter(record=>!record.returned))
          select.add(new Option(item.shelf+' · '+item.description+' · '+item.mark,item.id));
        const link = document.createElement('button');
        link.textContent='Inspect candidate';
        link.onclick=async()=>{
          if (!select.value) { notice.textContent='Choose an item after listening.'; return; }
          try { await api('/associate',{ref:claim.ref,item:select.value}); await dashboard(); }
          catch(error) { notice.textContent=error.message; }
        };
        row.append(select,link);
      }
    }
    if (claim.status==='Review') {
      const verify = document.createElement('button');
      verify.textContent = 'Inspect shelf '+claim.shelf;
      verify.onclick = () => handover(claim);
      row.append(verify);
    }
    claims.append(row);
  }
  for (const item of records.items) {
    const row = document.createElement('article');
    row.textContent = item.shelf+' · '+item.description+' · '+item.mark+(item.returned?' · Returned':'');
    document.getElementById('items').append(row);
  }
  button('add', foundForm);
  button('refresh', dashboard);
}
function handover(claim) {
  screen('<small class="meta">STAFF VERIFICATION</small><h2>Check the physical item</h2><p>Shelf <b>'+escapeHTML(claim.shelf)+'</b></p><article>Passenger said: '+escapeHTML(claim.mark)+'</article><article>Finder recorded: '+escapeHTML(claim.found_mark)+'</article><p>Confirm ownership with the traveller before recording the handover.</p><div class="controls"><button id="cancel">Keep under review</button><button class="primary" id="done">Verified · mark returned</button></div>');
  button('cancel', dashboard);
  button('done', async () => { await api('/return',{ref:claim.ref}); await dashboard(); });
}
function foundForm() {
  screen('<small class="meta">FOUND PROPERTY</small><h2>Log a found item</h2><p>Select a field, then speak. Check your entries before saving.</p>'+microphoneControls()+
    '<label>Item description<input id="description" placeholder="Bag, bottle or umbrella"></label><label>Private identifying mark<input id="mark" placeholder="Two or more descriptive words"></label><label>Storage shelf<input id="shelf"></label><div class="controls"><button id="cancel">Cancel</button><button class="primary" id="save">Confirm and save</button></div>');
  let active = document.getElementById('description');
  document.querySelectorAll('input').forEach(node=>node.onfocus=()=>{active=node;});
  bindMic(active, () => 'Describe the selected field.');
  button('mic', () => listen(active));
  button('cancel', dashboard);
  button('save', async () => {
    const values = {};
    for (const key of ['description','mark','shelf']) values[key]=document.getElementById(key).value;
    await api('/item', values);
    await dashboard();
  });
}
role.onclick = async () => {
  try {
    if (staff || role.textContent === 'Passenger view') {
      await api('/logout',{});
      staff = false;
      details = {};
      role.textContent = 'Staff desk ↗';
      passenger();
    } else {
      role.textContent = 'Passenger view';
      login();
    }
  } catch (err) { notice.textContent = err.message; }
};
passenger();


# MeraNishaan
A voice-first lost-and-found counter for an Indian bus depot. Track 05 • Everyday access.

## Start
From this directory run `docker compose up --build`. Open http://localhost:3000.
No API keys, environment variables, .env file, external packages or account setup.
The first container build needs access to the public python:3.12-alpine base image.
SQLite records persist in the counter-data volume.
Alternatively use Python 3.12: `python server.py` and open the same address.

## Review the demo
1. Choose **Record my report** on localhost or HTTPS and allow microphone access. Say what you lost and describe a private identifying mark in one short message.
2. Choose **Finish recording**, or wait for the 30-second limit. Listen back; re-record if needed. Choose **Send to counter** or select **Confirm by voice** and say "send" in a browser with working speech recognition.
3. Take the receipt to **Staff desk** (public reviewer PIN 2703). Play the saved clip. Choose a candidate from the private inventory and inspect it. Only verify the handover after a physical check.
4. For a separate transcription-based claim, choose **Use guided dictation or text**. Dictate a black umbrella and the identifying mark "laal dhaaga". The app can suggest shelf A-01 when available.
5. Try the guided flow with a silver button. An unresolved claim is saved without disclosing any inventory.

## Speech and scope
Use a microphone-capable browser on localhost or HTTPS. The Web Speech API handles one short utterance at a time; microphone access, voices, languages and network requirements depend on the browser. Use the language selector when needed. Replay questions, re-record or edit a misheard answer, then explicitly confirm. Wispr Flow can dictate into the focused answer field when installed separately. Typing follows the same path. No paid model or speech service is bundled.

The main flow records the original speech using MediaRecorder. It stores audio in local SQLite only after the passenger sends it. Staff listen and select a candidate themselves. This path needs no transcription provider. The guided alternative uses a small bilingual vocabulary for suggestions. The public reviewer PIN is for synthetic examples on a supervised device. Use no personal information. Real deployment requires individual staff accounts, deletion policies and field testing.


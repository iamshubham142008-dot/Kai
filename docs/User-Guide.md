# Kai 1.1.0 for Windows

Open Kai from the existing desktop shortcut. This upgrade uses the installed Electron and Python runtimes. Windows file properties and the original uninstaller may still show 1.0.0. Check **Settings → General → About Kai** for the app version.

## Choose an AI model

Click the model name at the top or go to **Settings → AI models**.

- **Local** uses Ollama on this PC. Choose Qwen 2.5 VL 3B for lower memory use or 7B for a larger model. Kai preserves a saved model choice. If the connection is offline, click **Start or install** and then **Verify**. Use **Test reply** to check actual generation. The local test sends a short prompt without history, images or saved memories.
- **Cloud** supports OpenAI, Google Gemini, Anthropic Claude, DeepSeek, xAI Grok, Mistral and Groq. Choose the provider first, paste its API key, and click **Load models / test key**. Choose an available chat model or enter its model ID, then click **Save & activate**. The provider can charge for API usage. Listing models checks account access. A model may have additional access or image restrictions. A saved key alone does not prove it works.
- To switch back, select **Local → Use local**. To delete a saved key, select its provider in **Cloud → Remove key** and confirm. Removing a key from Kai does not revoke it at the provider.

## Privacy

- Keys are encrypted for the current Windows user through Electron safeStorage. Keep keys out of chat and the model ID field. The app never needs your API key in a chat message.
- Cloud requests send the current prompt and up to three recent successful text turns from that provider and model. Switching models separates context. New chat clears the current conversation. Pinned memory is added only to local AI when enabled. Text you paste or type is part of the prompt.
- Images appear for review before you send them. An additional prompt names the provider before a cloud upload. Cloud dictation waits for a manual send. A provider receives the transcript, not the microphone recording.
- Weather searches and forecasts use Open-Meteo. Browser links, screen capture, app launches, media and power controls have separate permissions in **Settings → Privacy**. Cloud AI is controlled separately on the AI models tab. Local AI does not turn off weather or other network features you enable.
- Memory, preferences and protected keys are separate from the app files under %LOCALAPPDATA%\Kai\config. Keep storage.key with kai.sqlite. Memory exports are unencrypted JSON. Import adds entries and can duplicate them.

## Everyday controls

- Enter sends a message. Shift + Enter adds a line. Reverse them in General. Use **Commands** or type / outside a text field. Try **24 * 7**, **10 km to mi**, **/note Review chapter 3**, **/reminder 20m Stretch**, or **/vitals**.
- Use **Take a note**, **Set timer**, or **Reminder** from Home. Keep Kai running for scheduled alerts. You can enable closing to the tray in General. Use the tray menu to quit.
- Use the plus button, paste, or drop an image. Drag the companion to rotate it, scroll to zoom, and double-click to reset. Use Appearance to choose light, dark or system mode, five accents, chat text size, motion, panel visibility, quality, clock and opacity. The side panel hides in narrow windows.
- Ctrl + Shift + Space starts voice input. Voice has separate microphone, speaker, voice pack and wake controls. Camera settings include hand tracking and a gesture guide. Hiding the preview keeps the camera on. Use the active sensor button to stop, or minimize Kai.
- **Settings → Diagnostics → Run checks** verifies local dependencies. If the worker stops, use **Restart backend**. For an answer that failed, use **Edit & retry**.
- Local **/suggest** can propose supported commands. Review them carefully. Cloud text cannot trigger these proposals. Notepad asks before saving a new file under Documents\Kai Notes.

## Upgrade and recovery

The supplied update archive requires a working Kai 1.0.x Windows installation. It excludes personal data, credentials, Ollama model weights, voice assets and the original Electron and Python runtimes. Quit Kai from its tray before reinstalling or restoring. Extract the complete archive first and run Install-Kai.ps1 using PowerShell. The installer checks the target and preserves the previous app directory alongside the new one. It does not change your personal data folder.

To roll back, use the separate backup archive made from your original installation. Extract it and run Restore-Kai.ps1 with Kai closed. That script preserves the upgraded app directory and restores the old app and guide. Config and memories remain in place. The earlier release cannot use cloud credentials. Remove them before rollback if you no longer want them saved.

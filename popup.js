const answerBox = document.getElementById('answer');
const submitBtn = document.getElementById('submit');
const skipBtn = document.getElementById('skip');
const status = document.getElementById('status');

submitBtn.addEventListener('click', async () => {
  const text = answerBox.value.trim();
  if (!text) {
    status.textContent = 'Type something first, or hit Skip.';
    return;
  }
  submitBtn.disabled = true;
  await window.checkin.submit(text);
  status.textContent = 'Saved. Closing...';
  setTimeout(() => window.close(), 600);
});

skipBtn.addEventListener('click', () => {
  window.close();
});

// Let Cmd/Ctrl+Enter submit as a shortcut
answerBox.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
    submitBtn.click();
  }
});

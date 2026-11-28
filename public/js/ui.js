window.escapeHtml = function (value) {
    if (value === null || value === undefined) return '';
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
};

window.showInfoModal = function (key) {
    const data = KareState.siteInfoContent[key];
    if (data) {
        document.getElementById('infoTitle').textContent = data.title;
        document.getElementById('infoContent').innerHTML = data.html;
        document.getElementById('infoModalOverlay').style.display = 'flex';
    }
};

// Site içi Promise tabanlı onay ve veri girişi modalı (native confirm/prompt yerine)
let activeDialogResolver = null;

function openAppDialog({
    title = 'Onay',
    message = '',
    confirmText = 'Onayla',
    cancelText = 'Vazgeç',
    danger = false,
    withInput = false,
    inputPlaceholder = '',
    inputType = 'text'
}) {
    return new Promise((resolve) => {
        const overlay = document.getElementById('appDialogOverlay');
        if (!overlay) {
            resolve(withInput ? null : false);
            return;
        }

        const titleEl = document.getElementById('appDialogTitle');
        const msgEl = document.getElementById('appDialogMessage');
        const inputEl = document.getElementById('appDialogInput');
        const confirmBtn = document.getElementById('appDialogConfirmBtn');
        const cancelBtn = document.getElementById('appDialogCancelBtn');

        titleEl.textContent = title;
        msgEl.textContent = message;
        confirmBtn.textContent = confirmText;
        cancelBtn.textContent = cancelText;
        confirmBtn.className = 'app-dialog-btn ' + (danger ? 'app-dialog-btn-danger' : 'app-dialog-btn-primary');

        if (withInput) {
            inputEl.style.display = 'block';
            inputEl.type = inputType;
            inputEl.placeholder = inputPlaceholder;
            inputEl.value = '';
        } else {
            inputEl.style.display = 'none';
            inputEl.value = '';
        }

        const finish = (val) => {
            overlay.style.display = 'none';
            confirmBtn.onclick = null;
            cancelBtn.onclick = null;
            overlay.onclick = null;
            inputEl.onkeydown = null;
            activeDialogResolver = null;
            resolve(val);
        };

        activeDialogResolver = () => finish(withInput ? null : false);

        confirmBtn.onclick = () => finish(withInput ? inputEl.value.trim() : true);
        cancelBtn.onclick = () => finish(withInput ? null : false);
        overlay.onclick = (e) => {
            if (e.target === overlay) finish(withInput ? null : false);
        };
        inputEl.onkeydown = (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                finish(inputEl.value.trim());
            }
        };

        overlay.style.display = 'flex';
        if (withInput) {
            setTimeout(() => inputEl.focus(), 30);
        } else {
            setTimeout(() => confirmBtn.focus(), 30);
        }
    });
}

window.closeAppDialog = function () {
    if (typeof activeDialogResolver === 'function') {
        activeDialogResolver();
    }
};

window.showConfirmModal = function (options) {
    return openAppDialog({ ...options, withInput: false });
};

window.showPromptModal = function (options) {
    return openAppDialog({ ...options, withInput: true });
};

function initApp() {
    if(localStorage.getItem('karekoku_tema') === 'light') document.body.classList.add('light-theme');
    
    // Görünmez duvarları zorla kapat
    const mainOverlay = document.getElementById('overlay');
    if(mainOverlay) mainOverlay.style.display = 'none';
    
    const savedUser = sessionStorage.getItem('kareUser');
    const savedID = sessionStorage.getItem('kareID');
    const savedEmail = sessionStorage.getItem('kareEmail');
    const savedMailOnayliMi = sessionStorage.getItem('kareMailOnayliMi');
    
    if(savedUser && savedID && savedUser !== 'null') {
        KareState.aktifKullanici = savedUser; 
        KareState.aktifKullaniciID = savedID;
        KareState.aktifKullaniciEmail = savedEmail;
        KareState.aktifKullaniciMailOnayliMi = savedMailOnayliMi === 'true' || savedMailOnayliMi === true;
        if(document.getElementById('authBtn')) document.getElementById('authBtn').textContent = KareState.aktifKullanici;
        // Sayfa yenilendiğinde mevcut kullanıcının favorilerini yeniden yükle
        apiFetch(`${KareState.API_URL}/api/favoriler/${savedID}`)
            .then(r => r.ok ? r.json() : [])
            .then(favs => {
                KareState.favoriler = Array.isArray(favs) ? favs.map(Number) : [];
                if (typeof window.renderProducts === 'function' && KareState.db.length > 0) window.renderProducts(KareState.db);
            })
            .catch(() => {});
    } else {
        if(document.getElementById('authBtn')) document.getElementById('authBtn').textContent = 'Giriş Yap / Üye Ol';
    }

    // Eski oturumlardan kalma kalıcı localStorage sepetini temizle; sepet yalnızca aktif oturumda (sessionStorage) yaşar
    localStorage.removeItem('kareSepet');
    try {
        const savedCart = sessionStorage.getItem('kareSepet');
        KareState.sepet = savedCart ? JSON.parse(savedCart) : [];
    } catch (e) {
        KareState.sepet = [];
        sessionStorage.removeItem('kareSepet');
    }
    renderCart();

    vitriniDoldur();
    showView('anaSayfaView');

    // Escape tuşu ile modalları kapat
    document.addEventListener('keydown', (e) => {
        if(e.key === 'Escape') {
            closeAllDrawers();
            if(document.getElementById('checkoutOverlay').style.display === 'flex') closeCheckout();
            if(document.getElementById('loginModal').style.display === 'flex') toggleLogin();
            if(document.getElementById('quizOverlay').style.display === 'flex') closeQuiz();
            if(document.getElementById('infoModalOverlay').style.display === 'flex') document.getElementById('infoModalOverlay').style.display = 'none';
            if(document.getElementById('adresModalOverlay').style.display === 'flex') closeAdresModal();
            if(document.getElementById('appDialogOverlay') && document.getElementById('appDialogOverlay').style.display === 'flex') closeAppDialog();
        }
    });

    // Arama önerileri dışarı tıklayınca kapansın
    document.addEventListener('click', (e) => {
        const searchBar = document.querySelector('.search-bar');
        const box = document.getElementById('searchSuggestions');
        if(box && searchBar && !searchBar.contains(e.target)) box.style.display = 'none';
        
        // Açılır menü dışına tıklanınca kapanması
        if (!e.target.closest('.filter-dropdown')) {
            document.querySelectorAll('.filter-dropdown-content').forEach(el => el.classList.remove('show'));
        }
    });
}

window.toggleDropdown = function(id, event) {
    if(event) {
        event.stopPropagation();
        event.preventDefault();
    }
    const target = document.getElementById(id);
    const wasOpen = target.classList.contains('show');
    
    // Diğer tüm dropdownları kapat
    document.querySelectorAll('.filter-dropdown-content').forEach(el => el.classList.remove('show'));
    
    // Tıklanan kapalıysa aç
    if(!wasOpen) {
        target.classList.add('show');
    }
};

window.toggleMobileSidebar = function() { const sidebar = document.querySelector('.shop-sidebar'); const overlay = document.getElementById('sidebarOverlay'); if(sidebar) sidebar.classList.toggle('open'); if(overlay) overlay.classList.toggle('active'); };

if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', initApp);
} else {
    // Tüm modüller yüklendiğinde ve tanımlamalar bittiğinde çalıştır
    setTimeout(initApp, 0); 
}

window.showView = function(viewId, pushToHistory = true) {
    if(document.getElementById('anaSayfaView')) document.getElementById('anaSayfaView').style.display = 'none';
    if(document.getElementById('hesabimView')) document.getElementById('hesabimView').style.display = 'none';
    if(document.getElementById('urunDetayView')) document.getElementById('urunDetayView').style.display = 'none';
    if(document.getElementById(viewId)) document.getElementById(viewId).style.display = 'block';
    window.scrollTo(0,0);

    // Tarayıcının geçmişine (URL barına) bu adımı ekle
    if(pushToHistory) {
        history.pushState({ view: viewId }, "", "#" + viewId);
    }
};

// Kullanıcı tarayıcının "GERİ" tuşuna bastığında tetiklenecek olay
window.addEventListener('popstate', (event) => {
    if (event.state && event.state.view) {
        showView(event.state.view, false); // Geçmişten gelen sayfayı aç
    } else {
        showView('anaSayfaView', false); // Hiçbir şey yoksa anasayfaya at
    }
    const sticky = document.getElementById('stickyFooter');
    if(sticky) sticky.classList.remove('visible');
});

window.handleAuthClick = function() {
    const butonYazisi = document.getElementById('authBtn').innerText;
    
    if (butonYazisi.includes('Giriş Yap')) {
        toggleLogin(); 
    } else {
        const gercekKullanici = KareState.aktifKullanici || sessionStorage.getItem('kareUser');
        if(document.getElementById('accNameDisplay')) {
            document.getElementById('accNameDisplay').innerText = gercekKullanici;
        }
        
        showView('hesabimView'); 
        if(sessionStorage.getItem('kareRol') === 'Admin') {
            const adminLink = document.getElementById('adminLink');
            if(adminLink) adminLink.style.display = 'block';
        }
        try {
            hesapTabGoster('siparisler'); 
            siparisleriGetir();      
            adresleriGetir(); 
        } catch(e) { console.error("Hesabım yüklenirken hata:", e); }
    }
};

window.cikisYap = async function() {
    try {
        await apiFetch(`${KareState.API_URL}/api/logout`, { method: 'POST' });
    } catch (e) {
        console.warn('Logout isteği gönderilemedi:', e);
    }
    sessionStorage.removeItem('kareUser');
    sessionStorage.removeItem('kareID');
    sessionStorage.removeItem('kareEmail');
    sessionStorage.removeItem('kareMailOnayliMi');
    sessionStorage.removeItem('kareRol');
    sessionStorage.removeItem('kareSepet');
    localStorage.removeItem('kareSepet');
    localStorage.removeItem('kareToken');
    KareState.sepet = [];
    renderCart();
    KareState.aktifKullanici = null;
    KareState.aktifKullaniciID = null;
    KareState.aktifKullaniciEmail = null;
    KareState.aktifKullaniciMailOnayliMi = null;
    KareState.favoriler = [];
    const adminLink = document.getElementById('adminLink');
    if (adminLink) adminLink.style.display = 'none';
    if (document.getElementById('authBtn')) document.getElementById('authBtn').textContent = 'Giriş Yap / Üye Ol';
    if (typeof window.renderProducts === 'function' && KareState.db.length > 0) window.renderProducts(KareState.db);
    showView('anaSayfaView');
    showToast("Başarıyla çıkış yapıldı!");
};

window.formatTL = function(price) { return new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' }).format(price); };

window.temaDegistir = function() {
    document.body.classList.toggle('light-theme');
    localStorage.setItem('karekoku_tema', document.body.classList.contains('light-theme') ? 'light' : 'dark');
};

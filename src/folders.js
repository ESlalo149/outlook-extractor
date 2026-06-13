'use strict';

async function fetchAndShowFolders(token, backend) {
    state.folders = [];
    state.selectedFolders = new Set();
    ui.folderList.innerHTML = '<div class="oeml-folder-loading">Loading folders...</div>';

    try {
        const rawFolders = [];
        for await (const item of paged(token, backend, topFoldersUrl(backend))) {
            rawFolders.push(normalizeFolder(item, backend));
        }

        state.folders = rawFolders;
        state.selectedFolders = new Set(rawFolders.map((f) => f.id));

        renderFolderCheckboxes();
        log(`${rawFolders.length} folder(s) loaded.`);
    } catch (err) {
        log('ERROR loading folders:', err?.message || String(err));
        ui.folderList.innerHTML = '<div class="oeml-folder-error">Failed to load folders.</div>';
        state.folders = [];
    }

    updateButtons();
}

function renderFolderCheckboxes() {
    const container = ui.folderList;
    container.innerHTML = '';

    if (!state.folders.length) {
        container.innerHTML = '<div class="oeml-folder-muted">No folders loaded. Test your token first.</div>';
        return;
    }

    const selectAll = document.createElement('button');
    selectAll.className = 'oeml-folder-btn';
    selectAll.textContent = 'Select all';
    selectAll.addEventListener('click', () => {
        state.folders.forEach((f) => state.selectedFolders.add(f.id));
        refreshFolderChecks();
    });

    const deselectAll = document.createElement('button');
    deselectAll.className = 'oeml-folder-btn';
    deselectAll.textContent = 'Deselect all';
    deselectAll.addEventListener('click', () => {
        state.selectedFolders.clear();
        refreshFolderChecks();
    });

    const btnWrap = document.createElement('div');
    btnWrap.className = 'oeml-folder-btns';
    btnWrap.append(selectAll, deselectAll);

    container.append(btnWrap);

    state.folders.forEach((f) => {
        const label = document.createElement('label');
        label.className = 'oeml-folder-item';

        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = state.selectedFolders.has(f.id);
        cb.addEventListener('change', () => {
            if (cb.checked) state.selectedFolders.add(f.id);
            else state.selectedFolders.delete(f.id);
        });

        const span = document.createElement('span');
        span.textContent = f.displayName || '(unnamed)';

        const count = document.createElement('span');
        count.className = 'oeml-folder-count';
        count.textContent = `${f.totalItemCount ?? 0}`;

        label.append(cb, span, count);
        container.append(label);
    });

    const subRow = document.createElement('label');
    subRow.className = 'oeml-folder-item oeml-folder-sub';

    const subCb = document.createElement('input');
    subCb.type = 'checkbox';
    subCb.checked = state.includeSubfolders;
    subCb.addEventListener('change', () => {
        state.includeSubfolders = subCb.checked;
    });

    const subSpan = document.createElement('span');
    subSpan.textContent = 'Include subfolders';

    subRow.append(subCb, subSpan);
    container.append(subRow);
}

function refreshFolderChecks() {
    const folders = ui.folderList.querySelectorAll('.oeml-folder-item input[type="checkbox"]');
    folders.forEach((cb, i) => {
        if (i < state.folders.length) {
            cb.checked = state.selectedFolders.has(state.folders[i].id);
        }
    });
}

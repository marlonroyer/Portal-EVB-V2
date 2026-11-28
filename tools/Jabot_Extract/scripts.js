// ============================================
// JABOT Extract - Detecção Dinâmica + Remoção de Bordas + Modos de Recorte
// ============================================

pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.11.338/pdf.worker.min.js';

const CDN = {
    quagga: 'https://cdn.jsdelivr.net/npm/quagga@0.12.1/dist/quagga.min.js',
    tesseract: 'https://cdn.jsdelivr.net/npm/tesseract.js@4.1.1/dist/tesseract.js'
};

// Estado Global
const state = {
    pdfDoc: null,
    allBarcodes: [],
    processingStartTime: null,
    processingTimer: null,
    ocrWorker: null,
    usedFileNames: new Set()
};

// Elementos DOM
const elements = {
    pdfInput: document.getElementById('pdfInput'),
    dropZone: document.getElementById('dropZone'),
    fileSelected: document.getElementById('fileSelected'),
    fileName: document.getElementById('fileName'),
    uploadCard: document.getElementById('uploadCard'),
    configCard: document.getElementById('configCard'),
    pagesCard: document.getElementById('pagesCard'),
    progressCard: document.getElementById('progressCard'),
    resultsCard: document.getElementById('resultsCard'),
    pageCheckboxes: document.getElementById('pageCheckboxes'),
    pageCount: document.getElementById('pageCount'),
    progressText: document.getElementById('progressText'),
    progressFill: document.getElementById('progressFill'),
    progressDetail: document.getElementById('progressDetail'),
    imageContainer: document.getElementById('imageContainer'),
    emptyResults: document.getElementById('emptyResults'),
    downloadAllBtn: document.getElementById('downloadAll'),
    downloadAllContainer: document.getElementById('downloadAllContainer'),
    processingStats: document.getElementById('processingStats'),
    readCount: document.getElementById('readCount'),
    unreadCount: document.getElementById('unreadCount'),
    elapsedTime: document.getElementById('elapsedTime'),
    selectPdfButton: document.getElementById('selectPdfButton'),
    changePdfButton: document.getElementById('changePdfButton'),
    selectAllPagesBtn: document.getElementById('selectAllPagesBtn'),
    deselectAllPagesBtn: document.getElementById('deselectAllPagesBtn'),
    invertSelectionBtn: document.getElementById('invertSelectionBtn'),
    clearResultsBtn: document.getElementById('clearResultsBtn'),
    cropModeSelect: document.getElementById('cropMode')
};

const PDF_RENDER_SCALE = 9.0;
const CROP_PADDING_PT = { x: 6, y: 4 }; // Margem branca (em pontos PDF) ao redor do código recortado
const DARK_INK_THRESHOLD = 115;         // Ignora linhas/bordas cinza-claras e captura apenas texto/barras pretos
const ANTI_ALIAS_MARGIN_PX = 3;         // Folga mínima para preservar suavização das letras e barras
const FALLBACK_GRID = { rows: 11, cols: 4 };
const CROP_MODES = {
    FULL: 'full',
    NO_TOP_TEXT: 'no-top-text',
    BARCODE_ONLY: 'barcode-only'
};
const DEBUG = false;

function debugLog(...args) {
    if (DEBUG) console.log(...args);
}

function loadExternalScript(src, globalName) {
    if (window[globalName]) return Promise.resolve(window[globalName]);

    return new Promise((resolve, reject) => {
        const existingScript = document.querySelector(`script[data-loader="${globalName}"]`);
        if (existingScript) {
            existingScript.addEventListener('load', () => resolve(window[globalName]), { once: true });
            existingScript.addEventListener('error', reject, { once: true });
            return;
        }

        const script = document.createElement('script');
        script.src = src;
        script.async = true;
        script.dataset.loader = globalName;
        script.onload = () => resolve(window[globalName]);
        script.onerror = () => reject(new Error(`Não foi possível carregar ${globalName}.`));
        document.head.appendChild(script);
    });
}

function ensureQuagga() {
    return loadExternalScript(CDN.quagga, 'Quagga');
}

function ensureTesseract() {
    return loadExternalScript(CDN.tesseract, 'Tesseract');
}

// ============================================
// Inicialização e Controle de Modo de Recorte
// ============================================
document.addEventListener('DOMContentLoaded', function() {
    ensureCropModeControl();
    setupEventListeners();
});

function ensureCropModeControl() {
    if (elements.cropModeSelect) return;

    const existing = document.getElementById('cropMode');
    if (existing) {
        elements.cropModeSelect = existing;
        return;
    }

    if (!elements.configCard) return;

    const wrapper = document.createElement('div');
    wrapper.className = 'form-group crop-mode-group';
    wrapper.style.marginTop = '12px';

    const label = document.createElement('label');
    label.setAttribute('for', 'cropMode');
    label.textContent = 'Modo de recorte da imagem:';
    label.style.display = 'block';
    label.style.fontWeight = '600';
    label.style.marginBottom = '6px';

    const select = document.createElement('select');
    select.id = 'cropMode';
    select.name = 'cropMode';
    select.style.width = '100%';
    select.style.padding = '8px 10px';
    select.style.borderRadius = '6px';
    select.style.border = '1px solid #cbd5e1';
    select.style.fontSize = '0.95rem';
    select.style.backgroundColor = '#ffffff';

    const options = [
        { value: CROP_MODES.FULL, text: 'Completo (texto superior + barras + código inferior)' },
        { value: CROP_MODES.NO_TOP_TEXT, text: 'Sem texto superior (barras + código inferior)' },
        { value: CROP_MODES.BARCODE_ONLY, text: 'Somente código de barras (apenas barras)' }
    ];

    options.forEach(opt => {
        const optionEl = document.createElement('option');
        optionEl.value = opt.value;
        optionEl.textContent = opt.text;
        select.appendChild(optionEl);
    });

    wrapper.appendChild(label);
    wrapper.appendChild(select);

    const prefixInput = document.getElementById('prefixInput');
    if (prefixInput && prefixInput.parentElement && elements.configCard.contains(prefixInput.parentElement)) {
        prefixInput.parentElement.insertAdjacentElement('afterend', wrapper);
    } else {
        elements.configCard.appendChild(wrapper);
    }

    elements.cropModeSelect = select;
}

function getSelectedCropMode() {
    const select = elements.cropModeSelect || document.getElementById('cropMode');
    return select ? select.value : CROP_MODES.FULL;
}

function setupEventListeners() {
    elements.pdfInput.addEventListener('change', function(event) {
        const file = event.target.files[0];
        if (file && file.type === 'application/pdf') {
            handleFileSelect(file);
        } else {
            alert('Por favor, selecione um arquivo PDF válido.');
        }
    });

    if (elements.selectPdfButton) {
        elements.selectPdfButton.addEventListener('click', openFilePicker);
    }

    if (elements.changePdfButton) {
        elements.changePdfButton.addEventListener('click', openFilePicker);
    }

    if (elements.selectAllPagesBtn) {
        elements.selectAllPagesBtn.addEventListener('click', selectAllPages);
    }

    if (elements.deselectAllPagesBtn) {
        elements.deselectAllPagesBtn.addEventListener('click', deselectAllPages);
    }

    if (elements.invertSelectionBtn) {
        elements.invertSelectionBtn.addEventListener('click', invertSelection);
    }

    if (elements.clearResultsBtn) {
        elements.clearResultsBtn.addEventListener('click', clearResults);
    }

    if (elements.dropZone) {
        elements.dropZone.addEventListener('dragover', function(e) {
            e.preventDefault();
            e.stopPropagation();
            this.classList.add('drag-over');
        });

        elements.dropZone.addEventListener('dragleave', function(e) {
            e.preventDefault();
            e.stopPropagation();
            this.classList.remove('drag-over');
        });

        elements.dropZone.addEventListener('drop', function(e) {
            e.preventDefault();
            e.stopPropagation();
            this.classList.remove('drag-over');

            const file = e.dataTransfer.files[0];
            if (file) handleFileSelect(file);
        });

        elements.dropZone.addEventListener('click', function() {
            elements.pdfInput.click();
        });
    }

    if (elements.downloadAllBtn) {
        elements.downloadAllBtn.addEventListener('click', handleDownloadAll);
    }
}

function handleFileSelect(file) {
    debugLog('PDF carregado:', file.name);

    if (elements.dropZone) elements.dropZone.style.display = 'none';
    if (elements.fileSelected) {
        elements.fileSelected.style.display = 'flex';
        elements.fileName.textContent = file.name;
    }

    const fileReader = new FileReader();
    fileReader.onload = function() {
        const typedArray = new Uint8Array(this.result);
        loadPDF(typedArray);
    };
    fileReader.onerror = function(error) {
        console.error('Erro ao ler arquivo:', error);
        alert('Erro ao carregar o arquivo PDF');
    };
    fileReader.readAsArrayBuffer(file);
}

// ============================================
// Carregamento do PDF
// ============================================
function loadPDF(data) {
    debugLog('Iniciando carregamento do PDF...');
    const loadingTask = pdfjsLib.getDocument({ data });

    loadingTask.promise.then(function(pdf) {
        debugLog('PDF carregado com sucesso. Total de páginas:', pdf.numPages);
        state.pdfDoc = pdf;
        showPageSelection(pdf.numPages);
    }).catch(function(error) {
        console.error('Erro ao carregar o PDF:', error);
        alert('Erro ao carregar o PDF: ' + error.message);
    });
}

function showPageSelection(totalPages) {
    const pageCheckboxes = elements.pageCheckboxes;
    pageCheckboxes.innerHTML = '';

    for (let i = 1; i <= totalPages; i++) {
        const label = document.createElement('label');
        label.innerHTML = `<input type="checkbox" name="page" value="${i}" checked> Página ${i}`;
        pageCheckboxes.appendChild(label);
    }

    if (elements.configCard) elements.configCard.style.display = 'block';
    if (elements.pagesCard) elements.pagesCard.style.display = 'block';
    if (elements.pageCount) elements.pageCount.textContent = `${totalPages} páginas`;

    const processBtn = document.getElementById('processPages');
    if (processBtn) {
        const newBtn = processBtn.cloneNode(true);
        processBtn.parentNode.replaceChild(newBtn, processBtn);

        newBtn.addEventListener('click', function() {
            const selectedPages = [];
            document.querySelectorAll('input[name="page"]:checked').forEach(function(checkbox) {
                selectedPages.push(parseInt(checkbox.value, 10));
            });

            if (selectedPages.length === 0) {
                alert('Por favor, selecione pelo menos uma página.');
                return;
            }

            debugLog('Páginas selecionadas:', selectedPages);
            processSelectedPages(selectedPages);
        });
    }
}

// ============================================
// Processamento Principal
// ============================================
async function processSelectedPages(pages) {
    const cropMode = getSelectedCropMode();
    debugLog('Iniciando processamento das páginas:', pages, '| Modo de recorte:', cropMode);

    state.allBarcodes = [];
    state.usedFileNames = new Set();
    state.processingStartTime = Date.now();

    if (elements.progressCard) elements.progressCard.style.display = 'block';
    if (elements.resultsCard) elements.resultsCard.style.display = 'block';
    if (elements.processingStats) elements.processingStats.style.display = 'none';

    const imageContainer = elements.imageContainer;
    imageContainer.innerHTML = '';
    if (elements.emptyResults) elements.emptyResults.style.display = 'none';

    const progressText = elements.progressText;
    const progressFill = elements.progressFill;

    if (progressText) progressText.textContent = '0%';
    if (progressFill) progressFill.style.width = '0%';
    if (elements.progressDetail) elements.progressDetail.textContent = 'Preparando PDF...';

    let imageCounter = 1;
    let totalRead = 0;
    let totalUnread = 0;
    let totalBlank = 0;

    if (state.processingTimer) clearInterval(state.processingTimer);
    state.processingTimer = setInterval(updateElapsedTime, 1000);

    try {
        for (let i = 0; i < pages.length; i++) {
            const pageNumber = pages[i];
            debugLog(`Processando página ${pageNumber}...`);
            if (elements.progressDetail) {
                elements.progressDetail.textContent = `Página ${i + 1} de ${pages.length}`;
            }

            try {
                const page = await state.pdfDoc.getPage(pageNumber);
                const viewport = page.getViewport({ scale: PDF_RENDER_SCALE });
                const canvas = document.createElement('canvas');
                const context = canvas.getContext('2d', { willReadFrequently: true });
                canvas.height = viewport.height;
                canvas.width = viewport.width;

                // Fundo branco sólido antes da renderização
                context.fillStyle = '#FFFFFF';
                context.fillRect(0, 0, canvas.width, canvas.height);

                debugLog(`Renderizando página ${pageNumber}...`);
                await page.render({
                    canvasContext: context,
                    viewport: viewport
                }).promise;

                debugLog(`Extraindo códigos de barras da página ${pageNumber}...`);
                const barcodes = await extractBarcodesFromPage(page, canvas, viewport, cropMode);
                totalBlank += barcodes.blankCount || 0;
                debugLog(`Encontrados ${barcodes.length} códigos de barras`);

                for (let j = 0; j < barcodes.length; j++) {
                    const barcode = barcodes[j];
                    const resultItem = createResultItem(barcode);
                    imageContainer.appendChild(resultItem.container);

                    try {
                        let finalText = barcode.detectedCode || null;

                        if (!finalText) {
                            const barcodeText = await readBarcodeFromImage(barcode);
                            debugLog(`Código ${j + 1} (Quagga):`, barcodeText || 'Não lido');
                            finalText = barcodeText;

                            if (!finalText) {
                                resultItem.infoText.textContent = 'Lendo com OCR...';
                                const ocrText = await readTextWithOCR(barcode);
                                debugLog(`Código ${j + 1} (OCR):`, ocrText || 'Não lido');
                                finalText = ocrText;
                            }
                        } else {
                            debugLog(`Código ${j + 1} (PDF):`, finalText);
                        }

                        if (finalText) {
                            finalText = applyBasicCorrections(finalText);
                            debugLog(`Código ${j + 1} (Corrigido):`, finalText);
                        }

                        let fileName;
                        if (finalText && isValidCode(finalText)) {
                            fileName = createUniqueFilename(generateSafeFilename(finalText));
                            markBarcodeRead(resultItem, finalText);
                            totalRead++;
                        } else {
                            fileName = createFallbackFilename(imageCounter);
                            imageCounter++;
                            markBarcodeUnread(resultItem, 'Código não lido');
                            totalUnread++;
                        }

                        resultItem.downloadButton.style.display = 'inline-flex';
                        resultItem.downloadButton.onclick = function() {
                            downloadImage(barcode.src, fileName);
                        };

                        state.allBarcodes.push({
                            src: barcode.src,
                            name: fileName,
                            text: finalText || `sequencial_${imageCounter}`
                        });

                    } catch (readError) {
                        console.error('Erro na leitura do código:', readError);
                        const fileName = createFallbackFilename(imageCounter);
                        imageCounter++;

                        markBarcodeUnread(resultItem, 'Erro na leitura');
                        resultItem.downloadButton.style.display = 'inline-flex';
                        resultItem.downloadButton.onclick = function() {
                            downloadImage(barcode.src, fileName);
                        };

                        state.allBarcodes.push({
                            src: barcode.src,
                            name: fileName,
                            text: `erro_${imageCounter}`
                        });
                        totalUnread++;
                    }
                }

                const progress = ((i + 1) / pages.length) * 100;
                if (progressText) progressText.textContent = `${Math.round(progress)}%`;
                if (progressFill) progressFill.style.width = `${progress}%`;

            } catch (pageError) {
                console.error(`Erro ao processar página ${pageNumber}:`, pageError);
            }
        }

        if (progressText) progressText.textContent = 'Concluído!';
        if (elements.progressDetail) {
            const blankInfo = totalBlank > 0 ? `; ${totalBlank} espaço${totalBlank > 1 ? 's' : ''} em branco ignorado${totalBlank > 1 ? 's' : ''}` : '';
            elements.progressDetail.textContent = `${state.allBarcodes.length} códigos processados${blankInfo}`;
        }
        if (elements.downloadAllContainer) elements.downloadAllContainer.style.display = state.allBarcodes.length > 0 ? 'block' : 'none';
        if (elements.emptyResults) elements.emptyResults.style.display = state.allBarcodes.length > 0 ? 'none' : 'block';

        if (elements.processingStats) elements.processingStats.style.display = 'grid';
        if (elements.readCount) elements.readCount.textContent = totalRead;
        if (elements.unreadCount) elements.unreadCount.textContent = totalUnread;

        debugLog('Processamento concluído. Total de códigos:', state.allBarcodes.length);
        debugLog(`Lidos: ${totalRead}, Não lidos: ${totalUnread}`);

    } catch (error) {
        console.error('Erro no processamento:', error);
        if (progressText) progressText.textContent = 'Erro!';
        alert('Ocorreu um erro durante o processamento: ' + error.message);
    } finally {
        clearInterval(state.processingTimer);
        state.processingTimer = null;
        await terminateOCRWorker();
    }
}

function openFilePicker(event) {
    if (event) event.stopPropagation();
    elements.pdfInput.click();
}

// ============================================
// Extração Dinâmica Baseada nas Âncoras do PDF + Auto-Trim Sem Bordas
// ============================================
async function extractBarcodesFromPage(page, canvas, viewport, cropMode) {
    const anchors = await extractBarcodeAnchors(page, viewport);

    // Fallback caso o PDF não tenha camada de texto (ex.: PDF escaneado)
    if (anchors.length === 0) {
        debugLog('Nenhuma âncora de texto EVB encontrada. Usando grade de contingência.');
        return extractBarcodesFallbackGrid(canvas, cropMode);
    }

    const pairedHeights = anchors
        .filter(a => a.items.length >= 2)
        .map(a => a.bottom - a.top)
        .filter(h => h > 0);

    const medianLabelHeight = pairedHeights.length > 0
        ? median(pairedHeights)
        : canvas.height / (FALLBACK_GRID.rows * 1.35);

    anchors.forEach(anchor => {
        if (anchor.items.length === 1) {
            anchor.top = Math.max(0, anchor.bottom - medianLabelHeight);
            anchor.centerY = (anchor.top + anchor.bottom) / 2;
        }
    });

    // 1. Agrupa em linhas (de cima para baixo)
    const rowTolerance = Math.max(medianLabelHeight * 0.55, canvas.height * 0.02);
    const rows = [];

    anchors
        .slice()
        .sort((a, b) => a.centerY - b.centerY || a.centerX - b.centerX)
        .forEach(anchor => {
            let row = rows.find(r => Math.abs(r.centerY - anchor.centerY) <= rowTolerance);
            if (!row) {
                row = { centerY: anchor.centerY, items: [] };
                rows.push(row);
            }
            row.items.push(anchor);
            row.centerY = row.items.reduce((sum, item) => sum + item.centerY, 0) / row.items.length;
        });

    rows.sort((a, b) => a.centerY - b.centerY);
    rows.forEach(row => {
        row.items.sort((a, b) => a.centerX - b.centerX);
        row.top = Math.min(...row.items.map(a => a.top));
        row.bottom = Math.max(...row.items.map(a => a.bottom));
    });

    // 2. Agrupa em colunas (da esquerda para a direita)
    const colTolerance = canvas.width * 0.08;
    const cols = [];

    anchors
        .slice()
        .sort((a, b) => a.centerX - b.centerX)
        .forEach(anchor => {
            let col = cols.find(c => Math.abs(c.centerX - anchor.centerX) <= colTolerance);
            if (!col) {
                col = { centerX: anchor.centerX, items: [] };
                cols.push(col);
            }
            col.items.push(anchor);
            col.centerX = col.items.reduce((sum, item) => sum + item.centerX, 0) / col.items.length;
        });

    cols.sort((a, b) => a.centerX - b.centerX);
    const colCenters = cols.map(c => c.centerX);

    const colSteps = [];
    for (let i = 1; i < colCenters.length; i++) {
        colSteps.push(colCenters[i] - colCenters[i - 1]);
    }
    const defaultColStep = colSteps.length > 0 ? median(colSteps) : canvas.width / FALLBACK_GRID.cols;

    const rowSteps = [];
    for (let i = 1; i < rows.length; i++) {
        rowSteps.push(rows[i].centerY - rows[i - 1].centerY);
    }
    const defaultRowStep = rowSteps.length > 0 ? median(rowSteps) : canvas.height / FALLBACK_GRID.rows;

    const outerVerticalMargin = Math.max((defaultRowStep - medianLabelHeight) * 0.5, medianLabelHeight * 0.2);
    const padX = Math.round(PDF_RENDER_SCALE * CROP_PADDING_PT.x);
    const padY = Math.round(PDF_RENDER_SCALE * CROP_PADDING_PT.y);

    const barcodes = [];
    let blankCount = 0;

    // 3. Recorta cada etiqueta dentro da sua janela segura + segmentação por faixas
    for (let r = 0; r < rows.length; r++) {
        const row = rows[r];
        const topLimit = r > 0
            ? (rows[r - 1].bottom + row.top) / 2
            : Math.max(0, row.top - outerVerticalMargin);
        const bottomLimit = r < rows.length - 1
            ? (row.bottom + rows[r + 1].top) / 2
            : Math.min(canvas.height, row.bottom + outerVerticalMargin);

        for (let i = 0; i < row.items.length; i++) {
            const anchor = row.items[i];

            let colIdx = 0;
            let bestDist = Infinity;
            for (let c = 0; c < colCenters.length; c++) {
                const dist = Math.abs(colCenters[c] - anchor.centerX);
                if (dist < bestDist) {
                    bestDist = dist;
                    colIdx = c;
                }
            }

            const leftLimit = colIdx > 0
                ? (colCenters[colIdx - 1] + colCenters[colIdx]) / 2
                : Math.max(0, colCenters[colIdx] - defaultColStep / 2);
            const rightLimit = colIdx < colCenters.length - 1
                ? (colCenters[colIdx] + colCenters[colIdx + 1]) / 2
                : Math.min(canvas.width, colCenters[colIdx] + defaultColStep / 2);

            const searchX = Math.max(0, Math.floor(leftLimit) + 2);
            const searchY = Math.max(0, Math.floor(topLimit) + 2);
            const searchW = Math.min(canvas.width - searchX, Math.ceil(rightLimit - leftLimit) - 4);
            const searchH = Math.min(canvas.height - searchY, Math.ceil(bottomLimit - topLimit) - 4);

            if (searchW <= 10 || searchH <= 10) {
                blankCount++;
                continue;
            }

            const cropBox = findBarcodeCropBox(canvas, searchX, searchY, searchW, searchH, cropMode);
            if (!cropBox) {
                blankCount++;
                continue;
            }

            const barcodeCanvas = cropWithWhitePadding(canvas, cropBox, padX, padY);
            const src = barcodeCanvas.toDataURL('image/png');
            const barcodeImage = new Image();
            barcodeImage.src = src;
            barcodeImage.alt = `Código de barras ${anchor.code}`;

            barcodes.push({
                canvas: barcodeCanvas,
                image: barcodeImage,
                src,
                detectedCode: anchor.code
            });
        }
    }

    barcodes.blankCount = blankCount;
    return barcodes;
}

async function extractBarcodeAnchors(page, viewport) {
    const textContent = await page.getTextContent();
    const rawBoxes = [];

    textContent.items.forEach((item, index) => {
        const rawText = (item.str || '').trim();
        if (!rawText) return;

        const match = rawText.match(/EVB\s*0*\d+/i);
        if (!match) return;

        const code = normalizeEVBCode(match[0]);
        if (!code) return;

        const tx = item.transform[4] || 0;
        const ty = item.transform[5] || 0;
        const fontHeight = Math.hypot(item.transform[2] || 0, item.transform[3] || 0) || item.height || 10;
        const textWidth = item.width || (rawText.length * fontHeight * 0.55);

        const [vx1, vy1] = viewport.convertToViewportPoint(tx, ty - fontHeight * 0.25);
        const [vx2, vy2] = viewport.convertToViewportPoint(tx + textWidth, ty + fontHeight * 1.05);

        const left = Math.min(vx1, vx2);
        const right = Math.max(vx1, vx2);
        const top = Math.min(vy1, vy2);
        const bottom = Math.max(vy1, vy2);

        rawBoxes.push({
            code,
            left,
            right,
            top,
            bottom,
            centerX: (left + right) / 2,
            centerY: (top + bottom) / 2,
            index
        });
    });

    const maxPairDistX = viewport.width * 0.16;
    const maxPairDistY = viewport.height * 0.14;
    const clusters = [];

    rawBoxes.forEach(box => {
        const matchCluster = clusters.find(cluster =>
            cluster.code === box.code &&
            Math.abs(cluster.centerX - box.centerX) <= maxPairDistX &&
            Math.abs(cluster.centerY - box.centerY) <= maxPairDistY
        );

        if (matchCluster) {
            matchCluster.items.push(box);
            matchCluster.left = Math.min(matchCluster.left, box.left);
            matchCluster.right = Math.max(matchCluster.right, box.right);
            matchCluster.top = Math.min(matchCluster.top, box.top);
            matchCluster.bottom = Math.max(matchCluster.bottom, box.bottom);
            matchCluster.centerX = (matchCluster.left + matchCluster.right) / 2;
            matchCluster.centerY = (matchCluster.top + matchCluster.bottom) / 2;
        } else {
            clusters.push({
                code: box.code,
                items: [box],
                left: box.left,
                right: box.right,
                top: box.top,
                bottom: box.bottom,
                centerX: box.centerX,
                centerY: box.centerY
            });
        }
    });

    return clusters;
}

// Localiza somente a tinta preta (ignorando bordas cinzas) e aplica o modo de recorte escolhido
function findBarcodeCropBox(canvas, startX, startY, width, height, cropMode) {
    const context = canvas.getContext('2d', { willReadFrequently: true });
    const imageData = context.getImageData(startX, startY, width, height);
    const { data } = imageData;

    const stepX = 2;
    const rowDarkCounts = new Uint32Array(height);
    const rowMinX = new Int32Array(height).fill(width);
    const rowMaxX = new Int32Array(height).fill(-1);
    let totalDarkPixels = 0;

    for (let y = 0; y < height; y++) {
        const rowOffset = y * width;
        let darkInRow = 0;
        let rMinX = width;
        let rMaxX = -1;

        for (let x = 0; x < width; x += stepX) {
            const idx = (rowOffset + x) * 4;
            if (data[idx + 3] < 20) continue;

            const luminance = (data[idx] + data[idx + 1] + data[idx + 2]) / 3;
            if (luminance < DARK_INK_THRESHOLD) {
                darkInRow++;
                if (x < rMinX) rMinX = x;
                if (x > rMaxX) rMaxX = x;
            }
        }

        if (darkInRow >= 2) {
            rowDarkCounts[y] = darkInRow;
            rowMinX[y] = rMinX;
            rowMaxX[y] = rMaxX;
            totalDarkPixels += darkInRow;
        }
    }

    if (totalDarkPixels < 30) {
        return null;
    }

    // Segmenta faixas horizontais contínuas (ex.: [texto superior, código de barras, texto inferior])
    const rawBands = [];
    let inBand = false;
    let currentBand = null;

    for (let y = 0; y < height; y++) {
        if (rowDarkCounts[y] > 0) {
            if (!inBand) {
                inBand = true;
                currentBand = {
                    startY: y,
                    endY: y,
                    totalDark: rowDarkCounts[y]
                };
            } else {
                currentBand.endY = y;
                currentBand.totalDark += rowDarkCounts[y];
            }
        } else if (inBand) {
            rawBands.push(currentBand);
            inBand = false;
            currentBand = null;
        }
    }
    if (inBand && currentBand) {
        rawBands.push(currentBand);
    }

    // Une faixas separadas por lacunas minúsculas (ruído de 1–4 px)
    const mergedBands = [];
    for (const band of rawBands) {
        const prev = mergedBands[mergedBands.length - 1];
        if (prev && (band.startY - prev.endY) <= 4) {
            prev.endY = band.endY;
            prev.totalDark += band.totalDark;
        } else {
            mergedBands.push({ ...band });
        }
    }

    // Remove ruídos muito pequenos
    const bands = mergedBands.filter(b => (b.endY - b.startY + 1) >= 6);
    if (bands.length === 0) {
        return null;
    }

    // A faixa do código de barras é sempre a de maior densidade total de tinta preta
    let barcodeBandIndex = 0;
    for (let i = 1; i < bands.length; i++) {
        if (bands[i].totalDark > bands[barcodeBandIndex].totalDark) {
            barcodeBandIndex = i;
        }
    }

    let selectedStartY = bands[0].startY;
    let selectedEndY = bands[bands.length - 1].endY;

    if (cropMode === CROP_MODES.NO_TOP_TEXT) {
        selectedStartY = bands[barcodeBandIndex].startY;
        selectedEndY = bands[bands.length - 1].endY;
    } else if (cropMode === CROP_MODES.BARCODE_ONLY) {
        selectedStartY = bands[barcodeBandIndex].startY;
        selectedEndY = bands[barcodeBandIndex].endY;
    }

    // Calcula limites horizontais exatos apenas para as faixas selecionadas
    let minX = width;
    let maxX = -1;
    for (let y = selectedStartY; y <= selectedEndY; y++) {
        if (rowDarkCounts[y] > 0) {
            if (rowMinX[y] < minX) minX = rowMinX[y];
            if (rowMaxX[y] > maxX) maxX = rowMaxX[y];
        }
    }

    if (maxX <= minX || selectedEndY <= selectedStartY) {
        return null;
    }

    const safeMinX = Math.max(0, minX - ANTI_ALIAS_MARGIN_PX);
    const safeMaxX = Math.min(width - 1, maxX + stepX + ANTI_ALIAS_MARGIN_PX);
    const safeMinY = Math.max(0, selectedStartY - ANTI_ALIAS_MARGIN_PX);
    const safeMaxY = Math.min(height - 1, selectedEndY + ANTI_ALIAS_MARGIN_PX);

    return {
        x: startX + safeMinX,
        y: startY + safeMinY,
        width: safeMaxX - safeMinX + 1,
        height: safeMaxY - safeMinY + 1
    };
}

function cropWithWhitePadding(sourceCanvas, box, padX, padY) {
    const targetCanvas = document.createElement('canvas');
    targetCanvas.width = box.width + padX * 2;
    targetCanvas.height = box.height + padY * 2;

    const ctx = targetCanvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetCanvas.width, targetCanvas.height);

    ctx.drawImage(
        sourceCanvas,
        box.x, box.y, box.width, box.height,
        padX, padY, box.width, box.height
    );

    return targetCanvas;
}

// Contingência para PDFs sem texto pesquisável
function extractBarcodesFallbackGrid(canvas, cropMode) {
    const barcodes = [];
    const cellW = canvas.width / FALLBACK_GRID.cols;
    const cellH = canvas.height / FALLBACK_GRID.rows;
    const padX = Math.round(PDF_RENDER_SCALE * CROP_PADDING_PT.x);
    const padY = Math.round(PDF_RENDER_SCALE * CROP_PADDING_PT.y);
    let blankCount = 0;

    for (let row = 0; row < FALLBACK_GRID.rows; row++) {
        for (let col = 0; col < FALLBACK_GRID.cols; col++) {
            const x = Math.floor(col * cellW);
            const y = Math.floor(row * cellH);
            const w = Math.floor(cellW);
            const h = Math.floor(cellH);

            const cropBox = findBarcodeCropBox(canvas, x, y, w, h, cropMode);
            if (!cropBox) {
                blankCount++;
                continue;
            }

            const barcodeCanvas = cropWithWhitePadding(canvas, cropBox, padX, padY);
            const src = barcodeCanvas.toDataURL('image/png');
            const barcodeImage = new Image();
            barcodeImage.src = src;
            barcodeImage.alt = `Código de barras ${barcodes.length + 1}`;

            barcodes.push({
                canvas: barcodeCanvas,
                image: barcodeImage,
                src,
                detectedCode: null
            });
        }
    }

    barcodes.blankCount = blankCount;
    return barcodes;
}

function median(values) {
    if (!values.length) return 0;
    const sorted = values.slice().sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 !== 0
        ? sorted[mid]
        : (sorted[mid - 1] + sorted[mid]) / 2;
}

function normalizeEVBCode(text) {
    const match = String(text).toUpperCase().replace(/\s+/g, '').match(/^EVB0*(\d+)$/);
    if (!match) return null;
    return `EVB${match[1].padStart(6, '0')}`;
}

function createResultItem(barcode) {
    const container = document.createElement('div');
    container.className = 'result-item';

    const barcodeWrapper = document.createElement('div');
    barcodeWrapper.className = 'barcode-wrapper barcode-unread';
    barcodeWrapper.appendChild(barcode.image);
    container.appendChild(barcodeWrapper);

    const infoText = document.createElement('div');
    infoText.className = 'barcode-info';
    infoText.textContent = 'Lendo código...';
    container.appendChild(infoText);

    const downloadButton = document.createElement('button');
    downloadButton.className = 'btn btn-sm download-btn';
    downloadButton.type = 'button';
    downloadButton.textContent = 'Baixar';
    downloadButton.style.display = 'none';
    container.appendChild(downloadButton);

    return { container, barcodeWrapper, infoText, downloadButton };
}

function markBarcodeRead(resultItem, text) {
    resultItem.barcodeWrapper.className = 'barcode-wrapper barcode-read';
    resultItem.infoText.classList.add('is-read');
    resultItem.infoText.textContent = text;
}

function markBarcodeUnread(resultItem, message) {
    resultItem.barcodeWrapper.className = 'barcode-wrapper barcode-unread';
    resultItem.infoText.classList.remove('is-read');
    resultItem.infoText.innerHTML = '';

    const error = document.createElement('span');
    error.className = 'barcode-error';
    error.textContent = message;
    resultItem.infoText.appendChild(error);
}

// ============================================
// Leitura Quagga (Fallback)
// ============================================
async function readBarcodeFromImage(image) {
    const Quagga = await ensureQuagga();

    return new Promise((resolve) => {
        const timeout = setTimeout(() => {
            debugLog('Timeout na leitura do código de barras');
            resolve(null);
        }, 1200);

        try {
            Quagga.decodeSingle({
                decoder: {
                    readers: ['code_128_reader', 'code_39_reader']
                },
                locate: true,
                src: image.src,
                numOfWorkers: 0,
                inputStream: {
                    size: 800
                }
            }, function(result) {
                clearTimeout(timeout);
                if (result && result.codeResult) {
                    resolve(result.codeResult.code);
                } else {
                    resolve(null);
                }
            });
        } catch (error) {
            clearTimeout(timeout);
            console.error('Erro no Quagga:', error);
            resolve(null);
        }
    });
}

// ============================================
// OCR Tesseract (Fallback Reutilizável)
// ============================================
async function getOCRWorker() {
    if (state.ocrWorker) return state.ocrWorker;

    const Tesseract = await ensureTesseract();
    const worker = await Tesseract.createWorker({
        logger: progress => {
            if (progress.status === 'recognizing text') {
                debugLog(`Progresso OCR: ${Math.round(progress.progress * 100)}%`);
            }
        }
    });

    await worker.loadLanguage('eng');
    await worker.initialize('eng');
    await worker.setParameters({
        tessedit_char_whitelist: 'EVB0123456789 evb'
    });

    state.ocrWorker = worker;
    return worker;
}

async function readTextWithOCR(image) {
    try {
        const worker = await getOCRWorker();
        const { data: { text } } = await worker.recognize(image.canvas);
        debugLog('Texto detectado pelo OCR:', text);

        const cleanedText = cleanOCRText(text);
        debugLog('Texto limpo:', cleanedText);
        return cleanedText;
    } catch (error) {
        console.error('Erro no Tesseract OCR:', error);
        return null;
    }
}

async function terminateOCRWorker() {
    if (!state.ocrWorker) return;

    try {
        await state.ocrWorker.terminate();
    } catch (error) {
        console.warn('Não foi possível encerrar o OCR:', error);
    } finally {
        state.ocrWorker = null;
    }
}

// ============================================
// Limpeza e Correções
// ============================================
function cleanOCRText(text) {
    if (!text) return null;

    let cleaned = text.replace(/\s+/g, ' ').trim();

    const evbPatterns = [
        /EVB\s*\d+/i,
        /EVB\d+/i,
        /[Ee]VB\s*\d+/i
    ];

    for (const pattern of evbPatterns) {
        const match = cleaned.match(pattern);
        if (match) {
            let result = match[0];
            result = result.replace(/\s/g, '');
            result = result.replace(/^eVB/i, 'EVB');
            return result.toUpperCase();
        }
    }

    const generalPatterns = [
        /[A-Z]{3}\s*\d+/i,
        /\b[A-Z0-9]{6,10}\b/i,
        /[A-Z]{2,3}\d{4,7}/i
    ];

    for (const pattern of generalPatterns) {
        const matches = cleaned.match(pattern);
        if (matches) {
            let result = matches[0].replace(/\s/g, '');
            return result.toUpperCase();
        }
    }

    const finalResult = cleaned.replace(/\s/g, '').substring(0, 20);
    return finalResult || null;
}

function applyBasicCorrections(text) {
    if (!text) return null;

    let corrected = text.toUpperCase().replace(/\s+/g, '');

    const rejectedPatterns = [
        'IIIIIIM', 'IIIIIII', 'IIIIII', 'IIIII', 'IIII', 'III',
        'EVB00', 'EVB0', 'EVB'
    ];

    if (rejectedPatterns.includes(corrected)) {
        return null;
    }

    if (corrected.startsWith('EVB') && corrected.length > 3) {
        const afterEVB = corrected.substring(3);
        let numbersStartIndex = 0;

        for (let i = 0; i < afterEVB.length; i++) {
            if (!isNaN(afterEVB[i]) && afterEVB[i] !== ' ') {
                numbersStartIndex = i;
                break;
            }
        }

        if (numbersStartIndex > 0) {
            const numbers = afterEVB.substring(numbersStartIndex);
            corrected = 'EVB' + numbers;
        }
    }

    const evbWithLettersPattern = /^EVB([A-Z]+)(\d+)$/;
    const match = corrected.match(evbWithLettersPattern);
    if (match) {
        corrected = 'EVB' + match[2];
    }

    if (corrected.startsWith('EVB') && corrected.length > 3) {
        const prefix = corrected.substring(0, 3);
        const numbers = corrected.substring(3).replace(/O/g, '0');
        corrected = prefix + numbers;
    }

    if (corrected.startsWith('VB') && corrected.length >= 6) {
        corrected = 'E' + corrected;
    }

    if (corrected.startsWith('EVB') && corrected.length >= 9) {
        const numbersPart = corrected.substring(3);
        if (/[A-Z]/.test(numbersPart)) {
            const numbersOnly = numbersPart.replace(/[A-Z]/g, '');
            if (numbersOnly.length >= 6) {
                corrected = 'EVB' + numbersOnly;
            }
        }
    }

    const normalized = normalizeEVBCode(corrected);
    if (normalized) return normalized;

    return corrected;
}

function isValidCode(code) {
    if (!code || code.length < 6) return false;

    const invalidPatterns = [
        /^IIIIIIM/i,
        /^EVB00$/,
        /^[A-Z]*$/,
        /^\d*$/
    ];

    for (const pattern of invalidPatterns) {
        if (pattern.test(code)) return false;
    }

    if (code.startsWith('EVB') && code.length > 3) return true;
    if (code.length >= 6 && code.length <= 20) return true;

    return false;
}

function generateSafeFilename(barcodeText) {
    if (!barcodeText) return null;

    const safeName = barcodeText
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .substring(0, 100);

    return safeName + '.png';
}

function createUniqueFilename(fileName) {
    if (!fileName) return createFallbackFilename(state.allBarcodes.length + 1);

    const extIndex = fileName.lastIndexOf('.');
    const ext = extIndex >= 0 ? fileName.substring(extIndex) : '';
    const base = extIndex >= 0 ? fileName.substring(0, extIndex) : fileName;
    let finalFileName = fileName;
    let counter = 1;

    while (state.usedFileNames.has(finalFileName)) {
        finalFileName = `${base}_${counter}${ext}`;
        counter++;
    }

    state.usedFileNames.add(finalFileName);
    return finalFileName;
}

function createFallbackFilename(index) {
    const prefixInput = document.getElementById('prefixInput');
    const prefix = (prefixInput?.value || 'EVB').replace(/[^a-zA-Z0-9_-]/g, '') || 'EVB';
    return createUniqueFilename(`${prefix}${String(index).padStart(4, '0')}.png`);
}

function downloadImage(imageSrc, fileName) {
    const link = document.createElement('a');
    link.href = imageSrc;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}

// ============================================
// Download All e Utilitários
// ============================================
function handleDownloadAll() {
    if (state.allBarcodes.length === 0) {
        alert('Nenhum código de barras para baixar.');
        return;
    }

    const zip = new JSZip();
    const folder = zip.folder('codigos_de_barras');

    const totalBarcodes = state.allBarcodes.length;
    const readBarcodes = state.allBarcodes.filter(b => b.text && !b.text.startsWith('sequencial_') && !b.text.startsWith('erro_')).length;

    state.allBarcodes.forEach((barcode) => {
        const base64Data = barcode.src.split(',')[1];
        folder.file(barcode.name, base64Data, { base64: true });
    });

    zip.generateAsync({ type: 'blob' }).then(function(content) {
        const link = document.createElement('a');
        link.href = URL.createObjectURL(content);
        link.download = `codigos_de_barras_${readBarcodes}_lidos_de_${totalBarcodes}.zip`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        alert(`Download concluído!\nCódigos lidos: ${readBarcodes}/${totalBarcodes} (${Math.round((readBarcodes / totalBarcodes) * 100)}%)`);
    });
}

function updateElapsedTime() {
    if (state.processingStartTime && elements.elapsedTime) {
        const elapsed = Math.floor((Date.now() - state.processingStartTime) / 1000);
        const minutes = Math.floor(elapsed / 60);
        const seconds = elapsed % 60;
        elements.elapsedTime.textContent = `${minutes}:${seconds.toString().padStart(2, '0')}`;
    }
}

// Funções auxiliares para UI
function selectAllPages() {
    document.querySelectorAll('input[name="page"]').forEach(cb => cb.checked = true);
}

function deselectAllPages() {
    document.querySelectorAll('input[name="page"]').forEach(cb => cb.checked = false);
}

function invertSelection() {
    document.querySelectorAll('input[name="page"]').forEach(cb => cb.checked = !cb.checked);
}

function clearResults() {
    elements.imageContainer.innerHTML = '';
    if (elements.emptyResults) elements.emptyResults.style.display = 'block';
    if (elements.downloadAllContainer) elements.downloadAllContainer.style.display = 'none';
    if (elements.processingStats) elements.processingStats.style.display = 'none';
    state.allBarcodes = [];
}

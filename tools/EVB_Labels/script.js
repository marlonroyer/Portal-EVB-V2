const DEBUG = false;

const state = {
    imagens: new Map(),
    registros: [],
    planilhaCarregada: false,
    modeloEtiqueta: 'padrao',
    quantidadeBranco: 18
};

const elements = {
    imagensFile: document.getElementById('imagensFile'),
    excelFile: document.getElementById('excelFile'),
    imagensUploadArea: document.getElementById('imagensUploadArea'),
    excelUploadArea: document.getElementById('excelUploadArea'),
    statusImagens: document.getElementById('status-imagens'),
    statusPlanilha: document.getElementById('status-planilha'),
    previewCard: document.getElementById('previewCard'),
    gerarPdfBtn: document.getElementById('gerar-pdf'),
    etiquetaCount: document.getElementById('etiquetaCount'),
    emptyPreview: document.getElementById('emptyPreview'),
    progressCard: document.getElementById('progressCard'),
    progressFill: document.getElementById('progressFill'),
    progressText: document.getElementById('progressText'),
    progressDetail: document.getElementById('progressDetail'),
    etiquetasContainer: document.getElementById('etiquetas-container'),
    labelModelInputs: Array.from(document.querySelectorAll('input[name="labelModel"]')),
    quantidadeBrancoInput: document.getElementById('quantidadeBranco'),
    quantidadeBrancoWrap: document.getElementById('quantidadeBrancoWrap')
};

function debugLog(...args) {
    if (DEBUG) console.log(...args);
}

document.addEventListener('DOMContentLoaded', setup);

function setup() {
    ensureRedetPadraoStyles();
    ensureBlankQuantityControl();

    hide(elements.previewCard);
    hide(elements.gerarPdfBtn);
    hide(elements.progressCard);

    if (elements.imagensUploadArea && elements.imagensFile) {
        elements.imagensUploadArea.addEventListener('click', () => elements.imagensFile.click());
        elements.imagensFile.addEventListener('change', handleImagesChange);
    }
    if (elements.excelUploadArea && elements.excelFile) {
        elements.excelUploadArea.addEventListener('click', () => elements.excelFile.click());
        elements.excelFile.addEventListener('change', handleSpreadsheetChange);
    }
    if (elements.gerarPdfBtn) {
        elements.gerarPdfBtn.addEventListener('click', gerarPDF);
    }
    elements.labelModelInputs.forEach(input => {
        if (input.checked) state.modeloEtiqueta = input.value || 'padrao';
        input.addEventListener('change', handleModelChange);
    });

    atualizarControlesModo();
    atualizarPreview();
}

function ensureRedetPadraoStyles() {
    if (document.getElementById('evb-redet-padrao-styles')) return;

    const style = document.createElement('style');
    style.id = 'evb-redet-padrao-styles';
    style.textContent = `
        /* Controle de quantidade para etiquetas em branco */
        .evb-blank-qty-bar {
            display: flex;
            align-items: center;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 10px;
            margin: 12px 0;
            padding: 10px 14px;
            background: #f5f8f6;
            border: 1px solid #d3ddd7;
            border-radius: 8px;
            font-size: 0.9rem;
            color: #1f352b;
        }
        .evb-blank-qty-bar label {
            display: inline-flex;
            align-items: center;
            gap: 8px;
            font-weight: 600;
        }
        .evb-blank-qty-bar input[type="number"] {
            width: 82px;
            padding: 5px 8px;
            border: 1px solid #b9c8c0;
            border-radius: 6px;
            font-size: 0.92rem;
            text-align: center;
        }
        .evb-blank-qty-hint {
            font-size: 0.8rem;
            color: #54685e;
        }

        /* Novo modelo padronizado de etiqueta de redeterminacao (dados e em branco)
           Baseado no modelo EVB em PDF (102 mm x 29 mm, 18 etiquetas por folha A4)
           com linhas finas e suaves para impressao e recorte */
        .etiqueta.etiqueta-redet-padrao {
            width: 102mm;
            height: 29mm;
            padding: 0 !important;
            margin: 0;
            background: #ffffff;
            color: #111111;
            box-sizing: border-box;
            border: 0.8px solid rgba(0, 0, 0, 0.38) !important;
            display: grid !important;
            grid-template-columns: 19.5mm 1fr;
            font-family: "Times New Roman", Times, Georgia, serif;
            overflow: hidden;
            position: relative;
        }

        .etiqueta-redet-padrao *,
        .etiqueta-redet-padrao *::before,
        .etiqueta-redet-padrao *::after {
            box-sizing: border-box;
        }

        /* Coluna esquerda: EVB / Tombo + LogoEVB.png */
        .etiqueta-redet-padrao .redet-col-esq {
            display: flex;
            flex-direction: column;
            border-right: 0.65px solid rgba(0, 0, 0, 0.25);
            height: 100%;
            min-width: 0;
        }

        .etiqueta-redet-padrao .redet-evb-box {
            height: 9.8mm;
            border-bottom: 0.65px solid rgba(0, 0, 0, 0.25);
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            padding: 0.8mm 1mm;
            text-align: center;
            line-height: 1.08;
        }

        .etiqueta-redet-padrao .redet-evb-sigla {
            font-size: 11pt;
            font-weight: 700;
            letter-spacing: 0.3px;
            color: #111111;
        }

        .etiqueta-redet-padrao .redet-evb-num {
            font-size: 7.4pt;
            font-weight: 700;
            color: #222222;
            margin-top: 0.3mm;
            white-space: nowrap;
        }

        .etiqueta-redet-padrao .redet-logo-box {
            flex: 1;
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 1.2mm 1.5mm;
            overflow: hidden;
        }

        .etiqueta-redet-padrao .redet-logo-img {
            max-width: 100%;
            max-height: 16.5mm;
            width: auto;
            height: auto;
            object-fit: contain;
            display: block;
        }

        /* Coluna direita: Instituicao, Familia, Nome cientifico e Rodape Det / Data */
        .etiqueta-redet-padrao .redet-col-dir {
            display: flex;
            flex-direction: column;
            height: 100%;
            min-width: 0;
        }

        .etiqueta-redet-padrao .redet-instituicao {
            height: 5.1mm;
            border-bottom: 0.65px solid rgba(0, 0, 0, 0.24);
            display: flex;
            align-items: center;
            justify-content: center;
            padding: 0 1.8mm;
            font-size: 8.6pt;
            font-weight: 400;
            text-align: center;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            color: #111111;
        }

        .etiqueta-redet-padrao .redet-familia-row {
            height: 4.7mm;
            border-bottom: 0.65px solid rgba(0, 0, 0, 0.24);
            display: flex;
            align-items: center;
            padding: 0 2mm;
            font-size: 8.8pt;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.2px;
            color: #111111;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }

        .etiqueta-redet-padrao .redet-taxon-area {
            flex: 1;
            display: flex;
            flex-direction: column;
            justify-content: center;
            padding: 0.8mm 2mm;
            overflow: hidden;
            min-height: 0;
        }

        .etiqueta-redet-padrao .redet-nome-cientifico {
            font-size: 10pt;
            line-height: 1.15;
            color: #111111;
            word-break: break-word;
        }

        .etiqueta-redet-padrao .redet-nome-cientifico .genero,
        .etiqueta-redet-padrao .redet-nome-cientifico .epiteto {
            font-style: italic;
            font-weight: 700;
        }

        .etiqueta-redet-padrao .redet-nome-cientifico .autor {
            font-style: normal;
            font-weight: 400;
            font-size: 8.6pt;
        }

        .etiqueta-redet-padrao .redet-coletor-linha {
            font-size: 7.4pt;
            color: #333333;
            margin-top: 0.6mm;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }

        .etiqueta-redet-padrao .redet-rodape {
            height: 6.2mm;
            border-top: 0.65px solid rgba(0, 0, 0, 0.24);
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 2mm;
            padding: 0 2mm;
            font-size: 9.2pt;
            color: #111111;
        }

        .etiqueta-redet-padrao .redet-det-texto {
            flex: 1;
            min-width: 0;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }

        .etiqueta-redet-padrao .redet-data-texto {
            flex-shrink: 0;
            white-space: nowrap;
            font-size: 9pt;
            letter-spacing: 0.2px;
        }
    `;
    document.head.appendChild(style);
}

function ensureBlankQuantityControl() {
    if (elements.quantidadeBrancoInput) {
        state.quantidadeBranco = parseQuantidadeBranco(elements.quantidadeBrancoInput.value);
        elements.quantidadeBrancoInput.addEventListener('input', handleBlankQuantityChange);
        return;
    }

    const wrap = document.createElement('div');
    wrap.id = 'quantidadeBrancoWrap';
    wrap.className = 'evb-blank-qty-bar';
    wrap.style.display = 'none';
    wrap.innerHTML = `
        <label for="quantidadeBranco">
            Quantidade de etiquetas em branco:
            <input type="number" id="quantidadeBranco" min="1" max="180" step="1" value="18">
        </label>
        <span class="evb-blank-qty-hint">18 etiquetas preenchem exatamente 1 folha A4 (2 colunas x 9 linhas).</span>
    `;

    const anchor = elements.previewCard || elements.emptyPreview;
    if (anchor && anchor.parentNode) {
        anchor.parentNode.insertBefore(wrap, anchor);
    }

    elements.quantidadeBrancoWrap = wrap;
    elements.quantidadeBrancoInput = wrap.querySelector('#quantidadeBranco');
    if (elements.quantidadeBrancoInput) {
        elements.quantidadeBrancoInput.addEventListener('input', handleBlankQuantityChange);
    }
}

function parseQuantidadeBranco(rawValue) {
    const num = parseInt(rawValue, 10);
    if (!Number.isFinite(num) || num < 1) return 1;
    return Math.min(num, 180);
}

function handleBlankQuantityChange(event) {
    state.quantidadeBranco = parseQuantidadeBranco(event.target.value);
    if (state.modeloEtiqueta === 'redeterminacao-branco') {
        atualizarPreview();
    }
}

function handleModelChange(event) {
    state.modeloEtiqueta = event.target.value || 'padrao';
    atualizarControlesModo();
    atualizarPreview();
}

function atualizarControlesModo() {
    const isBlankMode = state.modeloEtiqueta === 'redeterminacao-branco';
    if (elements.quantidadeBrancoWrap) {
        elements.quantidadeBrancoWrap.style.display = isBlankMode ? '' : 'none';
    }
}

async function handleImagesChange(event) {
    const files = Array.from(event.target.files || []);
    state.imagens.clear();

    if (files.length === 0) {
        updateStatus(elements.statusImagens, 'Nenhum arquivo de código de barras selecionado', 'status-pendente');
        atualizarPreview();
        return;
    }

    updateStatus(elements.statusImagens, `Carregando ${files.length} arquivo${files.length > 1 ? 's' : ''}...`, 'status-carregando');

    try {
        const loadedGroups = await Promise.all(files.map(readBarcodeSourceFile));
        const loadedImages = loadedGroups.flat();

        if (loadedImages.length === 0) {
            throw new Error('Nenhuma imagem PNG encontrada nos arquivos selecionados.');
        }

        loadedImages.forEach(({ name, dataUrl }) => {
            state.imagens.set(name, dataUrl);
            state.imagens.set(normalizeFileName(name), dataUrl);
        });

        updateStatus(elements.statusImagens, `${loadedImages.length} imagem${loadedImages.length > 1 ? 'ns' : ''} carregada${loadedImages.length > 1 ? 's' : ''}`, 'status-sucesso');
        debugLog('Imagens carregadas:', Array.from(state.imagens.keys()));
        atualizarPreview();
    } catch (error) {
        console.error('Erro ao carregar imagens:', error);
        updateStatus(elements.statusImagens, 'Erro ao carregar códigos de barras', 'status-erro');
        alert(error.message || 'Erro ao carregar os códigos de barras.');
    }
}

async function readBarcodeSourceFile(file) {
    const name = String(file.name || '');
    if (/\.zip$/i.test(name)) return readZipImages(file);
    if (/\.png$/i.test(name)) return [await readImageFile(file)];
    return [];
}

function readImageFile(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = event => resolve({ name: file.name, dataUrl: event.target.result });
        reader.onerror = () => reject(new Error(`Erro ao carregar imagem: ${file.name}`));
        reader.readAsDataURL(file);
    });
}

async function readZipImages(file) {
    if (!window.JSZip) {
        throw new Error('A biblioteca para leitura de ZIP não foi carregada corretamente.');
    }

    const zip = await JSZip.loadAsync(file);
    const imageEntries = Object.values(zip.files)
        .filter(entry => !entry.dir && /\.png$/i.test(entry.name));

    if (imageEntries.length === 0) return [];

    return Promise.all(imageEntries.map(async entry => {
        const blob = await entry.async('blob');
        const dataUrl = await blobToDataUrl(blob);
        return {
            name: getBaseFileName(entry.name),
            dataUrl
        };
    }));
}

function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = event => resolve(event.target.result);
        reader.onerror = () => reject(new Error('Erro ao ler imagem dentro do ZIP.'));
        reader.readAsDataURL(blob);
    });
}

function getBaseFileName(path) {
    return String(path || '').split(/[\\/]/).pop().trim();
}

async function handleSpreadsheetChange(event) {
    const file = event.target.files[0];

    if (!file) {
        state.planilhaCarregada = false;
        state.registros = [];
        updateStatus(elements.statusPlanilha, 'Nenhuma planilha selecionada', 'status-pendente');
        atualizarPreview();
        return;
    }

    updateStatus(elements.statusPlanilha, 'Carregando planilha...', 'status-carregando');

    try {
        const data = await readArrayBuffer(file);
        const workbook = XLSX.read(new Uint8Array(data), { type: 'array' });
        const worksheet = workbook.Sheets[workbook.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' });

        if (rows.length === 0) {
            state.planilhaCarregada = false;
            state.registros = [];
            updateStatus(elements.statusPlanilha, 'Planilha vazia', 'status-erro');
            alert('A planilha está vazia.');
            atualizarPreview();
            return;
        }

        state.registros = processarDadosExcel(rows);
        state.planilhaCarregada = true;
        updateStatus(elements.statusPlanilha, `Planilha carregada (${file.name})`, 'status-sucesso');
        atualizarPreview();
    } catch (error) {
        console.error('Erro ao processar o arquivo Excel:', error);
        state.planilhaCarregada = false;
        state.registros = [];
        updateStatus(elements.statusPlanilha, 'Erro ao processar planilha', 'status-erro');
        alert('Erro ao processar o arquivo Excel. Verifique se o arquivo está no formato esperado.');
        atualizarPreview();
    }
}

function readArrayBuffer(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = event => resolve(event.target.result);
        reader.onerror = () => reject(new Error('Erro ao ler arquivo.'));
        reader.readAsArrayBuffer(file);
    });
}

function processarDadosExcel(rows) {
    const cabecalhos = rows[0] || [];
    const mapeamentoColunas = {
        numtombo: encontrarIndice(cabecalhos, ['numtombo']),
        family: encontrarIndice(cabecalhos, ['family']),
        genus: encontrarIndice(cabecalhos, ['genus']),
        sp1: encontrarIndice(cabecalhos, ['sp1']),
        author1: encontrarIndice(cabecalhos, ['author1']),
        detby: encontrarIndice(cabecalhos, ['detby']),
        detdd: encontrarIndice(cabecalhos, ['detdd']),
        detmm: encontrarIndice(cabecalhos, ['detmm']),
        detyy: encontrarIndice(cabecalhos, ['detyy']),
        colldd: encontrarIndice(cabecalhos, ['colldd']),
        collmm: encontrarIndice(cabecalhos, ['collmm']),
        collyy: encontrarIndice(cabecalhos, ['collyy']),
        collector: encontrarIndice(cabecalhos, ['collector']),
        number: encontrarIndice(cabecalhos, ['number']),
        projeto: encontrarIndice(cabecalhos, ['projeto'])
    };

    const colunasFaltantes = Object.entries(mapeamentoColunas)
        .filter(([, indice]) => indice === -1)
        .map(([nome]) => nome);

    if (colunasFaltantes.length > 0) {
        throw new Error(`Colunas não encontradas na planilha: ${colunasFaltantes.join(', ')}`);
    }

    const registros = [];

    for (let i = 1; i < rows.length; i++) {
        const linha = rows[i];
        if (!linha.some(celula => celula !== '' && celula !== null && celula !== undefined)) continue;

        const numtombo = cleanCell(linha[mapeamentoColunas.numtombo]);
        const codigoBarras = getBarcodeFileName(numtombo);

        registros.push({
            numtombo,
            evb: numtombo ? `EVB ${numtombo}` : '',
            familia: cleanCell(linha[mapeamentoColunas.family]),
            genero: cleanCell(linha[mapeamentoColunas.genus]),
            epiteto: cleanCell(linha[mapeamentoColunas.sp1]),
            autor: cleanCell(linha[mapeamentoColunas.author1]),
            determinador: cleanCell(linha[mapeamentoColunas.detby]),
            detDia: cleanCell(linha[mapeamentoColunas.detdd]),
            detMes: cleanCell(linha[mapeamentoColunas.detmm]),
            detAno: cleanCell(linha[mapeamentoColunas.detyy]),
            collDia: cleanCell(linha[mapeamentoColunas.colldd]),
            collMes: cleanCell(linha[mapeamentoColunas.collmm]),
            collAno: cleanCell(linha[mapeamentoColunas.collyy]),
            coletor: cleanCell(linha[mapeamentoColunas.collector]),
            numeroColeta: cleanCell(linha[mapeamentoColunas.number]),
            codigoBarras,
            projeto: cleanCell(linha[mapeamentoColunas.projeto])
        });
    }

    if (registros.length === 0) {
        throw new Error('Nenhum dado válido encontrado na planilha.');
    }

    debugLog(`Processados ${registros.length} registros.`);
    return registros;
}

function encontrarIndice(cabecalhos, possiveisNomes) {
    const normalizedHeaders = cabecalhos.map(cabecalho => normalizeHeader(cabecalho));

    for (const nome of possiveisNomes) {
        const exactIndex = normalizedHeaders.indexOf(normalizeHeader(nome));
        if (exactIndex !== -1) return exactIndex;
    }

    for (let i = 0; i < normalizedHeaders.length; i++) {
        for (const nome of possiveisNomes) {
            const normalizedName = normalizeHeader(nome);
            if (normalizedHeaders[i].includes(normalizedName) || normalizedName.includes(normalizedHeaders[i])) {
                debugLog(`Coluna "${cabecalhos[i]}" encontrada como correspondência parcial para "${nome}"`);
                return i;
            }
        }
    }

    return -1;
}

function atualizarPreview() {
    elements.etiquetasContainer.innerHTML = '';

    // Modo em branco: gera etiquetas diretamente sem exigir planilha
    if (state.modeloEtiqueta === 'redeterminacao-branco') {
        const qtd = parseQuantidadeBranco(state.quantidadeBranco);
        const fragment = document.createDocumentFragment();
        for (let i = 0; i < qtd; i++) {
            fragment.appendChild(criarEtiquetaRedeterminacaoBranco());
        }
        elements.etiquetasContainer.appendChild(fragment);

        show(elements.previewCard);
        show(elements.gerarPdfBtn);
        hide(elements.emptyPreview);
        const modo = getModeloAtual().labelSuffix;
        elements.etiquetaCount.textContent = `${qtd} etiqueta${qtd > 1 ? 's' : ''}${modo}`;
        return;
    }

    if (!state.planilhaCarregada || state.registros.length === 0) {
        hide(elements.previewCard);
        hide(elements.gerarPdfBtn);
        show(elements.emptyPreview);
        return;
    }

    const fragment = document.createDocumentFragment();
    state.registros.forEach(registro => {
        fragment.appendChild(criarEtiquetaPorModelo(registro));
    });
    elements.etiquetasContainer.appendChild(fragment);

    show(elements.previewCard);
    show(elements.gerarPdfBtn);
    hide(elements.emptyPreview);
    const modo = getModeloAtual().labelSuffix;
    elements.etiquetaCount.textContent = `${state.registros.length} etiqueta${state.registros.length > 1 ? 's' : ''}${modo}`;
}

function criarEtiquetaPorModelo(registro) {
    if (state.modeloEtiqueta === 'redeterminacao') return criarEtiquetaRedeterminacao(registro);
    if (state.modeloEtiqueta === 'redeterminacao-simples') return criarEtiquetaRedeterminacaoSimples(registro);
    if (state.modeloEtiqueta === 'redeterminacao-branco') return criarEtiquetaRedeterminacaoBranco();
    return criarEtiqueta(registro);
}

function getModeloAtual() {
    const modelos = {
        padrao: {
            labelSuffix: '',
            fileName: 'etiquetas.pdf',
            usaLayoutRedetPadrao: false
        },
        redeterminacao: {
            labelSuffix: ' de redeterminação',
            fileName: 'etiquetas_redeterminacao.pdf',
            usaLayoutRedetPadrao: false
        },
        'redeterminacao-simples': {
            labelSuffix: ' de redeterminação (planilha)',
            fileName: 'etiquetas_redeterminacao_simples.pdf',
            usaLayoutRedetPadrao: true
        },
        'redeterminacao-branco': {
            labelSuffix: ' de redeterminação (em branco)',
            fileName: 'etiquetas_redeterminacao_em_branco.pdf',
            usaLayoutRedetPadrao: true
        }
    };
    return modelos[state.modeloEtiqueta] || modelos.padrao;
}

function criarEtiqueta(registro) {
    const etiqueta = document.createElement('div');
    etiqueta.className = 'etiqueta';

    const colunaEsquerda = document.createElement('div');
    colunaEsquerda.className = 'coluna-esquerda';

    appendText(colunaEsquerda, 'div', 'evb', registro.evb);
    appendText(colunaEsquerda, 'div', 'familia', registro.familia);

    colunaEsquerda.appendChild(criarNomeCientifico(registro));

    const linhaColetor = document.createElement('div');
    linhaColetor.className = 'linha-coletor';
    appendText(linhaColetor, 'span', 'Coletor', registro.coletor ? `Col.: ${registro.coletor}` : '');
    if (registro.coletor && registro.numeroColeta) linhaColetor.appendChild(document.createTextNode(' '));
    appendText(linhaColetor, 'span', 'NumeroColeta', registro.numeroColeta);
    colunaEsquerda.appendChild(linhaColetor);
    appendText(colunaEsquerda, 'div', 'determinador', registro.determinador ? `Det.: ${registro.determinador}` : '');
    appendText(colunaEsquerda, 'span', 'data', formatCollectionDate(registro));
    appendText(colunaEsquerda, 'div', 'projeto', registro.projeto);

    const colunaDireita = document.createElement('div');
    colunaDireita.className = 'coluna-direita';

    const logo = document.createElement('img');
    logo.src = 'LogoEVB.png';
    logo.alt = 'Logo EVB';
    logo.className = 'etiqueta-logo';
    colunaDireita.appendChild(logo);

    if (registro.codigoBarras) {
        const barcode = document.createElement('img');
        barcode.src = getBarcodeImageSource(registro.codigoBarras);
        barcode.alt = 'Código de barras';
        barcode.className = 'codigo-barras';
        barcode.onerror = () => barcode.classList.add('codigo-barras-ausente');
        colunaDireita.appendChild(barcode);
    }

    etiqueta.appendChild(colunaEsquerda);
    etiqueta.appendChild(colunaDireita);
    return etiqueta;
}

function criarEtiquetaRedeterminacao(registro) {
    const etiqueta = document.createElement('div');
    etiqueta.className = 'etiqueta etiqueta-redeterminacao';

    const colunaEsquerda = document.createElement('div');
    colunaEsquerda.className = 'coluna-esquerda';

    appendText(colunaEsquerda, 'div', 'evb', registro.evb);
    appendText(colunaEsquerda, 'div', 'tipo-etiqueta', 'Redeterminação');
    appendText(colunaEsquerda, 'div', 'familia', registro.familia);

    colunaEsquerda.appendChild(criarNomeCientifico(registro));

    const linhaColetor = document.createElement('div');
    linhaColetor.className = 'linha-coletor';
    appendText(linhaColetor, 'span', 'Coletor', registro.coletor ? `Col.: ${registro.coletor}` : '');
    if (registro.coletor && registro.numeroColeta) linhaColetor.appendChild(document.createTextNode(' '));
    appendText(linhaColetor, 'span', 'NumeroColeta', registro.numeroColeta);
    colunaEsquerda.appendChild(linhaColetor);

    const blocoRedeterminacao = document.createElement('div');
    blocoRedeterminacao.className = 'redeterminacao-bloco';
    appendText(blocoRedeterminacao, 'div', 'redeterminador', registro.determinador ? `Redet.: ${registro.determinador}` : 'Redet.:');
    appendText(blocoRedeterminacao, 'div', 'data-redeterminacao', `Data: ${formatDeterminationDate(registro) || '____/____/____'}`);
    colunaEsquerda.appendChild(blocoRedeterminacao);

    const colunaDireita = document.createElement('div');
    colunaDireita.className = 'coluna-direita';

    const logo = document.createElement('img');
    logo.src = 'LogoEVB.png';
    logo.alt = 'Logo EVB';
    logo.className = 'etiqueta-logo';
    colunaDireita.appendChild(logo);

    if (registro.codigoBarras) {
        const barcode = document.createElement('img');
        barcode.src = getBarcodeImageSource(registro.codigoBarras);
        barcode.alt = 'Código de barras';
        barcode.className = 'codigo-barras';
        barcode.onerror = () => barcode.classList.add('codigo-barras-ausente');
        colunaDireita.appendChild(barcode);
    }

    etiqueta.appendChild(colunaEsquerda);
    etiqueta.appendChild(colunaDireita);
    return etiqueta;
}

/* --------------------------------------------------------------------------
   Modelo padronizado de Redeterminacao (inspirado no PDF do EVB):
   - Versao preenchida com dados da planilha (criarEtiquetaRedeterminacaoSimples)
   - Versao em branco para especialistas visitantes (criarEtiquetaRedeterminacaoBranco)
   -------------------------------------------------------------------------- */
function criarEtiquetaRedetPadraoBase(registro, emBranco) {
    const etiqueta = document.createElement('div');
    etiqueta.className = 'etiqueta etiqueta-redet-padrao';

    // Coluna esquerda: EVB (+ tombo quando preenchido) e LogoEVB.png
    const colEsq = document.createElement('div');
    colEsq.className = 'redet-col-esq';

    const evbBox = document.createElement('div');
    evbBox.className = 'redet-evb-box';
    appendText(evbBox, 'div', 'redet-evb-sigla', 'EVB');
    if (!emBranco && registro && registro.numtombo) {
        appendText(evbBox, 'div', 'redet-evb-num', registro.numtombo);
    }
    colEsq.appendChild(evbBox);

    const logoBox = document.createElement('div');
    logoBox.className = 'redet-logo-box';
    const logo = document.createElement('img');
    logo.src = 'LogoEVB.png';
    logo.alt = 'Logo EVB';
    logo.className = 'redet-logo-img';
    logoBox.appendChild(logo);
    colEsq.appendChild(logoBox);

    // Coluna direita: Cabecalho UNILA, Familia, Area do Nome Cientifico e Rodape Det / Data
    const colDir = document.createElement('div');
    colDir.className = 'redet-col-dir';

    appendText(
        colDir,
        'div',
        'redet-instituicao',
        'Universidade Federal de Integração Latino - Americana'
    );

    appendText(
        colDir,
        'div',
        'redet-familia-row',
        emBranco ? '' : (registro.familia || '')
    );

    const taxonArea = document.createElement('div');
    taxonArea.className = 'redet-taxon-area';

    if (!emBranco && registro) {
        taxonArea.appendChild(criarNomeCientifico(registro, 'redet-nome-cientifico'));

        if (registro.coletor || registro.numeroColeta) {
            const colInfo = [registro.coletor, registro.numeroColeta].filter(Boolean).join(' ');
            appendText(taxonArea, 'div', 'redet-coletor-linha', `Col.: ${colInfo}`);
        }
    }
    colDir.appendChild(taxonArea);

    const rodape = document.createElement('div');
    rodape.className = 'redet-rodape';

    const detTexto = !emBranco && registro && registro.determinador
        ? `Det: ${registro.determinador}`
        : 'Det:';
    const dataTexto = !emBranco && registro && formatDeterminationDate(registro)
        ? formatDeterminationDate(registro)
        : '___/___/___';

    appendText(rodape, 'span', 'redet-det-texto', detTexto);
    appendText(rodape, 'span', 'redet-data-texto', dataTexto);
    colDir.appendChild(rodape);

    etiqueta.appendChild(colEsq);
    etiqueta.appendChild(colDir);
    return etiqueta;
}

function criarEtiquetaRedeterminacaoSimples(registro) {
    return criarEtiquetaRedetPadraoBase(registro, false);
}

function criarEtiquetaRedeterminacaoBranco() {
    return criarEtiquetaRedetPadraoBase(null, true);
}

async function gerarPDF() {
    const { jsPDF } = window.jspdf || {};
    if (!jsPDF) {
        alert('A biblioteca de PDF não foi carregada corretamente.');
        return;
    }

    const etiquetas = Array.from(document.querySelectorAll('.etiqueta'));
    if (etiquetas.length === 0) {
        alert('Nenhuma etiqueta encontrada para exportar.');
        return;
    }

    const modelo = getModeloAtual();
    const doc = new jsPDF('p', 'mm', 'a4');

    // Dimensoes ajustadas para o modelo padronizado (18 etiquetas/pagina com margem segura)
    const larguraEtiqueta = modelo.usaLayoutRedetPadrao ? 101 : 105;
    const alturaEtiqueta = modelo.usaLayoutRedetPadrao ? 29 : 29.7;
    const margemX = modelo.usaLayoutRedetPadrao ? 4 : 0;
    const margemY = modelo.usaLayoutRedetPadrao ? 14 : 10;
    const maxEtiquetasPorLinha = 2;

    let x = margemX;
    let y = margemY;

    show(elements.progressCard);
    elements.gerarPdfBtn.disabled = true;
    updateProgress(0, 'Preparando etiquetas...');

    try {
        for (let index = 0; index < etiquetas.length; index++) {
            updateProgress(
                Math.round((index / etiquetas.length) * 100),
                `Processando etiqueta ${index + 1} de ${etiquetas.length}...`
            );

            const canvas = await html2canvas(etiquetas[index], {
                scale: 5,
                backgroundColor: '#ffffff'
            });
            const imgData = canvas.toDataURL('image/png', 1.0);
            doc.addImage(imgData, 'PNG', x, y, larguraEtiqueta, alturaEtiqueta);

            x += larguraEtiqueta;
            if ((index + 1) % maxEtiquetasPorLinha === 0) {
                x = margemX;
                y += alturaEtiqueta;
            }

            if (y + alturaEtiqueta > doc.internal.pageSize.getHeight() - margemY && index < etiquetas.length - 1) {
                doc.addPage();
                x = margemX;
                y = margemY;
            }
        }

        updateProgress(100, 'PDF gerado com sucesso!');
        doc.save(modelo.fileName);
    } catch (error) {
        console.error('Erro ao gerar PDF:', error);
        updateProgress(0, 'Erro ao gerar PDF.');
        alert('Erro ao gerar o PDF. Verifique se todas as imagens foram carregadas corretamente.');
    } finally {
        elements.gerarPdfBtn.disabled = false;
        setTimeout(() => hide(elements.progressCard), 1800);
    }
}

function appendText(parent, tagName, className, value) {
    const element = document.createElement(tagName);
    element.className = className;
    element.textContent = value || '';
    parent.appendChild(element);
    return element;
}

function updateStatus(container, text, className) {
    if (!container) return;
    const statusText = container.querySelector('.status-text');
    if (statusText) statusText.textContent = text;
    container.className = `status-indicator ${className}`;
}

function updateProgress(percent, detail) {
    elements.progressFill.style.width = `${percent}%`;
    elements.progressText.textContent = `${percent}%`;
    elements.progressDetail.textContent = detail;
}

function getBarcodeImageSource(fileName) {
    return state.imagens.get(fileName)
        || state.imagens.get(normalizeFileName(fileName))
        || `codigos_barras/${fileName}`;
}

function getBarcodeFileName(numtombo) {
    if (!numtombo) return '';
    const normalized = String(numtombo).replace(/^EVB/i, '').replace(/\D/g, '');
    return `EVB${normalized.padStart(6, '0')}.png`;
}

function criarNomeCientifico(registro, className = 'nome-cientifico') {
    const taxon = document.createElement('div');
    taxon.className = className;
    appendText(taxon, 'span', 'genero', registro.genero);
    if (registro.genero && registro.epiteto) taxon.appendChild(document.createTextNode(' '));
    appendText(taxon, 'span', 'epiteto', registro.epiteto);
    if ((registro.genero || registro.epiteto) && registro.autor) taxon.appendChild(document.createTextNode(' '));
    appendText(taxon, 'span', 'autor', registro.autor);
    return taxon;
}

function formatCollectionDate(registro) {
    return formatDateParts(registro.collDia, registro.collMes, registro.collAno);
}

function formatDeterminationDate(registro) {
    return formatDateParts(registro.detDia, registro.detMes, registro.detAno);
}

function formatDateParts(day, month, year) {
    return [day, monthToRoman(month), year].filter(Boolean).join(' / ');
}

function monthToRoman(value) {
    const romans = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
    const numeric = Number(String(value || '').trim().replace(/\D/g, ''));
    return numeric >= 1 && numeric <= 12 ? romans[numeric] : String(value || '').trim();
}

function normalizeFileName(fileName) {
    const match = String(fileName).match(/EVB\s*0*(\d+)\.png$/i);
    if (!match) return String(fileName).trim();
    return `EVB${match[1].padStart(6, '0')}.png`;
}

function normalizeHeader(value) {
    return String(value || '').trim().toLowerCase();
}

function cleanCell(value) {
    return String(value ?? '').trim();
}

function show(element) {
    if (element) element.style.display = '';
}

function hide(element) {
    if (element) element.style.display = 'none';
}

/* ==========================================================================
   EVB Remessas - Logica da ferramenta e geracao de PDFs (jsPDF + AutoTable)
   Herbário Evaldo Buttura - UNILA
   Processamento 100% local no navegador.
   ========================================================================== */

(function () {
  "use strict";

  /* ------------------------------------------------------------------------
     Dados institucionais padrao do remetente (EVB - UNILA)
     ------------------------------------------------------------------------ */
  const DEFAULT_SENDER = {
    nome: "Herbário Evaldo Buttura, UNILA",
    ac: "Laura Cristina Pires Lima",
    endereco: "Avenida Tarquínio Joslin dos Santos, 1000 - Jardim Universitário",
    cidade: "Foz do Iguaçu",
    uf: "PR",
    pais: "Brasil",
    cep: "85870-650",
    cnpj: "11.806.275/0001-33"
  };

  /* ------------------------------------------------------------------------
     Textos legais obrigatorios (preservados integralmente)
     ------------------------------------------------------------------------ */
  const LEGAL_TEXT_P1 =
    "Declaro que não me enquadro no conceito de contribuinte previsto no art. 4º da Lei Complementar nº 87/1996, uma vez que não realizo, com habitualidade ou em volume que caracterize intuito comercial, operações de circulação de mercadoria, ainda que se iniciem no exterior, ou estou dispensado da emissão da nota fiscal por força da legislação tributária vigente, responsabilizando-me, nos termos da lei e a quem de direito, por informações inverídicas.";

  const LEGAL_TEXT_P2 =
    "Declaro ainda que não estou postando conteúdo inflamável, explosivo, causador de combustão espontânea, tóxico, corrosivo, gás ou qualquer outro conteúdo que conste na lista de proibições e restrições, disponível no site dos Correios: https://www.correios.com.br/enviar/proibicoes-e-restricoes/proibicoes-e-restricoes.";

  const OBS_TEXT =
    "Constitui crime contra a ordem tributária suprimir ou reduzir tributo, ou contribuição social e qualquer acessório (Lei 8.137/90 Art. 1º, V).";

  /* ------------------------------------------------------------------------
     Estado interno dos itens da declaracao
     ------------------------------------------------------------------------ */
  let itemsState = [];

  /* ------------------------------------------------------------------------
     Utilitarios de formatacao, mascaras e datas
     ------------------------------------------------------------------------ */
  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function getTodayIsoLocal() {
    const now = new Date();
    return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
  }

  function formatIsoDateToBr(isoStr) {
    if (!isoStr || !/^\d{4}-\d{2}-\d{2}$/.test(isoStr)) {
      return "";
    }
    const parts = isoStr.split("-");
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }

  function getCurrentTimestampBr() {
    const now = new Date();
    const d = `${pad2(now.getDate())}/${pad2(now.getMonth() + 1)}/${now.getFullYear()}`;
    const t = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
    return `Documento gerado em: ${d} às ${t}`;
  }

  function formatCurrencyBr(value) {
    const num = Number.isFinite(value) && value >= 0 ? value : 0;
    return (
      "R$ " +
      num.toLocaleString("pt-BR", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      })
    );
  }

  function parseCurrencyBr(str) {
    if (typeof str === "number") {
      return Number.isFinite(str) && str >= 0 ? str : 0;
    }
    if (!str) return 0;
    const cleaned = String(str)
      .replace(/R\$/gi, "")
      .replace(/\s+/g, "")
      .replace(/\./g, "")
      .replace(",", ".");
    const parsed = parseFloat(cleaned);
    if (!Number.isFinite(parsed) || parsed < 0) {
      return 0;
    }
    return Math.round(parsed * 100) / 100;
  }

  function formatCepMask(value) {
    const digits = String(value || "").replace(/\D/g, "").slice(0, 8);
    if (digits.length > 5) {
      return `${digits.slice(0, 5)}-${digits.slice(5)}`;
    }
    return digits;
  }

  function formatCnpjMask(value) {
    const digits = String(value || "").replace(/\D/g, "").slice(0, 14);
    let out = digits;
    if (digits.length > 12) {
      out = `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
    } else if (digits.length > 8) {
      out = `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8)}`;
    } else if (digits.length > 5) {
      out = `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5)}`;
    } else if (digits.length > 2) {
      out = `${digits.slice(0, 2)}.${digits.slice(2)}`;
    }
    return out;
  }

  function sanitizeFilenamePart(text) {
    const cleaned = String(text || "")
      .trim()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "");
    return cleaned || "SEM_GUIA";
  }

  function getEl(id) {
    return document.getElementById(id);
  }

  /* ------------------------------------------------------------------------
     Carregamento do logotipo ./LogoEVB.png para insercao no jsPDF
     (sem Base64 fixo no codigo; usa o arquivo local carregado no DOM)
     ------------------------------------------------------------------------ */
  function loadLogoDataUrl() {
    return new Promise((resolve) => {
      const domImg = getEl("evb-logo-img");
      if (domImg && domImg.complete && domImg.naturalWidth > 0) {
        try {
          const canvas = document.createElement("canvas");
          canvas.width = domImg.naturalWidth;
          canvas.height = domImg.naturalHeight;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(domImg, 0, 0);
          const dataUrl = canvas.toDataURL("image/png");
          resolve({
            dataUrl,
            width: domImg.naturalWidth,
            height: domImg.naturalHeight
          });
          return;
        } catch (err) {
          resolve(null);
          return;
        }
      }

      const img = new Image();
      img.onload = function () {
        try {
          const canvas = document.createElement("canvas");
          canvas.width = img.naturalWidth;
          canvas.height = img.naturalHeight;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0);
          resolve({
            dataUrl: canvas.toDataURL("image/png"),
            width: img.naturalWidth,
            height: img.naturalHeight
          });
        } catch (err) {
          resolve(null);
        }
      };
      img.onerror = function () {
        resolve(null);
      };
      img.src = "./LogoEVB.png";
    });
  }

  /* ------------------------------------------------------------------------
     Preenchimento e leitura dos dados do formulario
     ------------------------------------------------------------------------ */
  function fillDefaultSender() {
    getEl("rem-nome").value = DEFAULT_SENDER.nome;
    getEl("rem-ac").value = DEFAULT_SENDER.ac;
    getEl("rem-endereco").value = DEFAULT_SENDER.endereco;
    getEl("rem-cidade").value = DEFAULT_SENDER.cidade;
    getEl("rem-uf").value = DEFAULT_SENDER.uf;
    getEl("rem-pais").value = DEFAULT_SENDER.pais;
    getEl("rem-cep").value = DEFAULT_SENDER.cep;
    getEl("rem-cnpj").value = DEFAULT_SENDER.cnpj;
  }

  function resetDefaultItems() {
    itemsState = [
      {
        conteudo: "Plantas secas para estudos científicos sem valor comercial",
        quantidade: 1,
        valorUnitario: 0
      }
    ];
    renderItemsTable();
  }

  function collectFormData() {
    const totalQty = itemsState.reduce((acc, item) => acc + item.quantidade, 0);
    const totalVal = itemsState.reduce(
      (acc, item) => acc + Math.round(item.quantidade * item.valorUnitario * 100) / 100,
      0
    );

    return {
      guiaNumero: getEl("guia-numero").value.trim(),
      dataIso: getEl("declaracao-data").value,
      dataBr: formatIsoDateToBr(getEl("declaracao-data").value),
      pesoTotal: getEl("declaracao-peso").value.trim(),
      assinatura: getEl("declaracao-assinatura").value.trim(),
      duasVias: getEl("opt-duas-vias").checked,
      destinatario: {
        nome: getEl("dest-nome").value.trim(),
        sigla: getEl("dest-sigla").value.trim(),
        ac: getEl("dest-ac").value.trim(),
        endereco: getEl("dest-endereco").value.trim(),
        cidade: getEl("dest-cidade").value.trim(),
        uf: getEl("dest-uf").value.trim(),
        cep: getEl("dest-cep").value.trim(),
        cnpj: getEl("dest-cnpj").value.trim()
      },
      remetente: {
        nome: getEl("rem-nome").value.trim(),
        ac: getEl("rem-ac").value.trim(),
        endereco: getEl("rem-endereco").value.trim(),
        cidade: getEl("rem-cidade").value.trim(),
        uf: getEl("rem-uf").value.trim(),
        pais: getEl("rem-pais").value.trim(),
        cep: getEl("rem-cep").value.trim(),
        cnpj: getEl("rem-cnpj").value.trim()
      },
      itens: itemsState.map((item, idx) => ({
        numero: idx + 1,
        conteudo: item.conteudo.trim(),
        quantidade: item.quantidade,
        valorUnitario: item.valorUnitario,
        total: Math.round(item.quantidade * item.valorUnitario * 100) / 100
      })),
      totais: {
        quantidade: totalQty,
        valor: Math.round(totalVal * 100) / 100
      }
    };
  }

  /* ------------------------------------------------------------------------
     Manipulacao dinamica da tabela de itens
     ------------------------------------------------------------------------ */
  function renderItemsTable() {
    const tbody = getEl("items-tbody");
    tbody.innerHTML = "";

    itemsState.forEach((item, index) => {
      const tr = document.createElement("tr");
      const lineTotal = Math.round(item.quantidade * item.valorUnitario * 100) / 100;

      // Coluna Item
      const tdNum = document.createElement("td");
      tdNum.className = "item-num-cell";
      tdNum.textContent = String(index + 1);
      tr.appendChild(tdNum);

      // Coluna Conteudo
      const tdDesc = document.createElement("td");
      const descInput = document.createElement("textarea");
      descInput.rows = 1;
      descInput.value = item.conteudo;
      descInput.placeholder = "Descrição do material enviado";
      descInput.setAttribute("aria-label", `Conteúdo do item ${index + 1}`);
      descInput.addEventListener("input", (e) => {
        itemsState[index].conteudo = e.target.value;
        updatePreviews();
      });
      tdDesc.appendChild(descInput);
      tr.appendChild(tdDesc);

      // Coluna Quantidade
      const tdQty = document.createElement("td");
      const qtyInput = document.createElement("input");
      qtyInput.type = "number";
      qtyInput.min = "1";
      qtyInput.step = "1";
      qtyInput.className = "item-qty-input";
      qtyInput.value = String(item.quantidade);
      qtyInput.setAttribute("aria-label", `Quantidade do item ${index + 1}`);
      qtyInput.addEventListener("input", (e) => {
        let val = parseInt(e.target.value, 10);
        if (!Number.isFinite(val) || val < 0) {
          val = 0;
          e.target.value = "0";
        }
        itemsState[index].quantidade = val;
        updateRowAndTotals(tr, index);
        updatePreviews();
      });
      qtyInput.addEventListener("blur", (e) => {
        let val = parseInt(e.target.value, 10);
        if (!Number.isFinite(val) || val < 1) {
          val = 1;
          e.target.value = "1";
          itemsState[index].quantidade = val;
          updateRowAndTotals(tr, index);
          updatePreviews();
        }
      });
      tdQty.appendChild(qtyInput);
      tr.appendChild(tdQty);

      // Coluna Valor unitario
      const tdVal = document.createElement("td");
      const valInput = document.createElement("input");
      valInput.type = "text";
      valInput.inputMode = "decimal";
      valInput.className = "item-val-input";
      valInput.value = item.valorUnitario.toLocaleString("pt-BR", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      });
      valInput.setAttribute("aria-label", `Valor unitário do item ${index + 1}`);
      valInput.addEventListener("input", (e) => {
        // Permite digitar numeros e virgula, bloqueando sinal negativo
        const sanitized = e.target.value.replace(/[^0-9,]/g, "");
        if (sanitized !== e.target.value) {
          e.target.value = sanitized;
        }
        itemsState[index].valorUnitario = parseCurrencyBr(sanitized);
        updateRowAndTotals(tr, index);
        updatePreviews();
      });
      valInput.addEventListener("blur", (e) => {
        const parsed = parseCurrencyBr(e.target.value);
        itemsState[index].valorUnitario = parsed;
        e.target.value = parsed.toLocaleString("pt-BR", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2
        });
        updateRowAndTotals(tr, index);
        updatePreviews();
      });
      tdVal.appendChild(valInput);
      tr.appendChild(tdVal);

      // Coluna Total
      const tdTotal = document.createElement("td");
      tdTotal.className = "item-total-cell";
      tdTotal.textContent = formatCurrencyBr(lineTotal);
      tr.appendChild(tdTotal);

      // Coluna Acao
      const tdAct = document.createElement("td");
      tdAct.className = "text-center";
      const removeBtn = document.createElement("button");
      removeBtn.type = "button";
      removeBtn.className = "btn-remove-item";
      removeBtn.textContent = "X";
      removeBtn.title = "Excluir item";
      removeBtn.disabled = itemsState.length <= 1;
      removeBtn.addEventListener("click", () => {
        if (itemsState.length <= 1) return;
        itemsState.splice(index, 1);
        renderItemsTable();
        updatePreviews();
      });
      tdAct.appendChild(removeBtn);
      tr.appendChild(tdAct);

      tbody.appendChild(tr);
    });

    updateSummaryTotals();
  }

  function updateRowAndTotals(tr, index) {
    const item = itemsState[index];
    const lineTotal = Math.round(item.quantidade * item.valorUnitario * 100) / 100;
    const totalCell = tr.querySelector(".item-total-cell");
    if (totalCell) {
      totalCell.textContent = formatCurrencyBr(lineTotal);
    }
    updateSummaryTotals();
  }

  function updateSummaryTotals() {
    const totalQty = itemsState.reduce((acc, item) => acc + item.quantidade, 0);
    const totalVal = itemsState.reduce(
      (acc, item) => acc + Math.round(item.quantidade * item.valorUnitario * 100) / 100,
      0
    );
    getEl("summary-total-qty").textContent = String(totalQty);
    getEl("summary-total-val").textContent = formatCurrencyBr(totalVal);
  }

  /* ------------------------------------------------------------------------
     Atualizacao das pre-visualizacoes em tempo real
     ------------------------------------------------------------------------ */
  function updatePreviews() {
    const data = collectFormData();
    const nowStamp = getCurrentTimestampBr();

    // --- Preview 1: Etiqueta de enderecamento ---
    getEl("prev-etq-guia").textContent = data.guiaNumero || "-";
    getEl("prev-etq-data").textContent = data.dataBr || "-";

    getEl("prev-etq-dest-nome").textContent =
      data.destinatario.nome || "Informe o nome do destinatário";

    if (data.destinatario.sigla) {
      getEl("prev-etq-dest-sigla").textContent = data.destinatario.sigla;
      getEl("prev-etq-dest-sigla-wrap").classList.remove("hidden");
    } else {
      getEl("prev-etq-dest-sigla-wrap").classList.add("hidden");
    }

    if (data.destinatario.ac) {
      getEl("prev-etq-dest-ac").textContent = data.destinatario.ac;
      getEl("prev-etq-dest-ac-wrap").classList.remove("hidden");
    } else {
      getEl("prev-etq-dest-ac-wrap").classList.add("hidden");
    }

    if (data.destinatario.cnpj) {
      getEl("prev-etq-dest-cnpj").textContent = data.destinatario.cnpj;
      getEl("prev-etq-dest-cnpj-wrap").classList.remove("hidden");
    } else {
      getEl("prev-etq-dest-cnpj-wrap").classList.add("hidden");
    }

    getEl("prev-etq-dest-endereco").textContent = data.destinatario.endereco || "-";
    const destCidadeUf = [data.destinatario.cidade, data.destinatario.uf]
      .filter(Boolean)
      .join(" - ");
    getEl("prev-etq-dest-cidade-uf").textContent = destCidadeUf || "-";
    getEl("prev-etq-dest-cep").textContent = data.destinatario.cep || "-";

    // Remetente na etiqueta
    getEl("prev-etq-rem-nome").textContent = data.remetente.nome || "-";
    if (data.remetente.ac) {
      getEl("prev-etq-rem-ac").textContent = data.remetente.ac;
      getEl("prev-etq-rem-ac-wrap").classList.remove("hidden");
    } else {
      getEl("prev-etq-rem-ac-wrap").classList.add("hidden");
    }
    getEl("prev-etq-rem-endereco").textContent = data.remetente.endereco || "-";
    const remLoc = [
      [data.remetente.cidade, data.remetente.uf].filter(Boolean).join(" - "),
      data.remetente.pais
    ]
      .filter(Boolean)
      .join(", ");
    getEl("prev-etq-rem-cidade-uf-pais").textContent = remLoc || "-";
    getEl("prev-etq-rem-cep").textContent = data.remetente.cep || "-";

    if (data.remetente.cnpj) {
      getEl("prev-etq-rem-cnpj").textContent = data.remetente.cnpj;
      getEl("prev-etq-rem-cnpj-wrap").classList.remove("hidden");
    } else {
      getEl("prev-etq-rem-cnpj-wrap").classList.add("hidden");
    }

    getEl("prev-etq-gerado").textContent = nowStamp;

    // --- Preview 2: Declaracao de conteudo ---
    getEl("prev-decl-guia").textContent = data.guiaNumero || "-";

    // Remetente na declaracao
    getEl("prev-decl-rem-nome").textContent = data.remetente.nome || "-";
    if (data.remetente.ac) {
      getEl("prev-decl-rem-ac").textContent = data.remetente.ac;
      getEl("prev-decl-rem-ac-wrap").classList.remove("hidden");
    } else {
      getEl("prev-decl-rem-ac-wrap").classList.add("hidden");
    }
    getEl("prev-decl-rem-endereco").textContent = data.remetente.endereco || "-";
    getEl("prev-decl-rem-cidade").textContent = data.remetente.cidade || "-";
    getEl("prev-decl-rem-uf").textContent = data.remetente.uf || "-";
    getEl("prev-decl-rem-cep").textContent = data.remetente.cep || "-";
    if (data.remetente.cnpj) {
      getEl("prev-decl-rem-cnpj").textContent = data.remetente.cnpj;
      getEl("prev-decl-rem-cnpj-wrap").classList.remove("hidden");
    } else {
      getEl("prev-decl-rem-cnpj-wrap").classList.add("hidden");
    }

    // Destinatario na declaracao
    const destNomeDecl = [data.destinatario.nome, data.destinatario.sigla]
      .filter(Boolean)
      .join(" - ");
    getEl("prev-decl-dest-nome").textContent = destNomeDecl || "-";
    if (data.destinatario.ac) {
      getEl("prev-decl-dest-ac").textContent = data.destinatario.ac;
      getEl("prev-decl-dest-ac-wrap").classList.remove("hidden");
    } else {
      getEl("prev-decl-dest-ac-wrap").classList.add("hidden");
    }
    getEl("prev-decl-dest-endereco").textContent = data.destinatario.endereco || "-";
    getEl("prev-decl-dest-cidade").textContent = data.destinatario.cidade || "-";
    getEl("prev-decl-dest-uf").textContent = data.destinatario.uf || "-";
    getEl("prev-decl-dest-cep").textContent = data.destinatario.cep || "-";
    if (data.destinatario.cnpj) {
      getEl("prev-decl-dest-cnpj").textContent = data.destinatario.cnpj;
      getEl("prev-decl-dest-cnpj-wrap").classList.remove("hidden");
    } else {
      getEl("prev-decl-dest-cnpj-wrap").classList.add("hidden");
    }

    // Itens na declaracao
    const prevTbody = getEl("prev-decl-items-tbody");
    prevTbody.innerHTML = "";
    data.itens.forEach((item) => {
      const tr = document.createElement("tr");

      const td1 = document.createElement("td");
      td1.className = "text-center";
      td1.textContent = String(item.numero);

      const td2 = document.createElement("td");
      td2.textContent = item.conteudo || "(sem descrição)";

      const td3 = document.createElement("td");
      td3.className = "text-center";
      td3.textContent = String(item.quantidade);

      const td4 = document.createElement("td");
      td4.className = "text-right";
      td4.textContent = formatCurrencyBr(item.valorUnitario);

      const td5 = document.createElement("td");
      td5.className = "text-right";
      td5.textContent = formatCurrencyBr(item.total);

      tr.append(td1, td2, td3, td4, td5);
      prevTbody.appendChild(tr);
    });

    getEl("prev-decl-total-qty").textContent = String(data.totais.quantidade);
    getEl("prev-decl-total-val").textContent = formatCurrencyBr(data.totais.valor);
    getEl("prev-decl-peso").textContent = data.pesoTotal || "";
    getEl("prev-decl-data").textContent = data.dataBr || "DD/MM/AAAA";
    getEl("prev-decl-assinatura").textContent = data.assinatura || "";
    getEl("prev-decl-gerado").textContent = nowStamp;

    if (data.duasVias) {
      getEl("prev-decl-cut-hint").classList.remove("hidden");
    } else {
      getEl("prev-decl-cut-hint").classList.add("hidden");
    }
  }

  /* ------------------------------------------------------------------------
     Validacao do formulario antes da geracao dos PDFs
     ------------------------------------------------------------------------ */
  function clearValidationUI() {
    const banner = getEl("validation-banner");
    const list = getEl("validation-list");
    banner.classList.add("hidden");
    list.innerHTML = "";
    document.querySelectorAll(".field-invalid").forEach((el) => {
      el.classList.remove("field-invalid");
    });
  }

  function validateForm() {
    clearValidationUI();
    const errors = [];
    const data = collectFormData();

    function requireField(id, label, value) {
      if (!value) {
        errors.push({ id, msg: `Preencha o campo obrigatório: ${label}.` });
      }
    }

    requireField("guia-numero", "Número da Guia de Remessa", data.guiaNumero);
    requireField("declaracao-data", "Data da Declaração / Envio", data.dataBr);

    requireField("dest-nome", "Nome do destinatário", data.destinatario.nome);
    requireField("dest-endereco", "Endereço do destinatário", data.destinatario.endereco);
    requireField("dest-cidade", "Cidade do destinatário", data.destinatario.cidade);
    requireField("dest-uf", "UF do destinatário", data.destinatario.uf);
    requireField("dest-cep", "CEP do destinatário", data.destinatario.cep);

    if (data.destinatario.cep && data.destinatario.cep.replace(/\D/g, "").length !== 8) {
      errors.push({ id: "dest-cep", msg: "O CEP do destinatário deve conter 8 dígitos." });
    }

    if (data.destinatario.cnpj && data.destinatario.cnpj.replace(/\D/g, "").length !== 14) {
      errors.push({ id: "dest-cnpj", msg: "O CNPJ do destinatário, quando informado, deve conter 14 dígitos." });
    }

    requireField("rem-nome", "Nome do remetente", data.remetente.nome);
    requireField("rem-endereco", "Endereço do remetente", data.remetente.endereco);
    requireField("rem-cidade", "Cidade do remetente", data.remetente.cidade);
    requireField("rem-uf", "UF do remetente", data.remetente.uf);
    requireField("rem-pais", "País do remetente", data.remetente.pais);
    requireField("rem-cep", "CEP do remetente", data.remetente.cep);

    if (data.remetente.cep && data.remetente.cep.replace(/\D/g, "").length !== 8) {
      errors.push({ id: "rem-cep", msg: "O CEP do remetente deve conter 8 dígitos." });
    }

    if (data.remetente.cnpj && data.remetente.cnpj.replace(/\D/g, "").length !== 14) {
      errors.push({ id: "rem-cnpj", msg: "O CNPJ do remetente, quando informado, deve conter 14 dígitos." });
    }

    if (!data.itens.length) {
      errors.push({ id: "btn-add-item", msg: "Adicione ao menos um item na Declaração de Conteúdo." });
    } else {
      data.itens.forEach((item) => {
        if (!item.conteudo) {
          errors.push({ id: "items-table", msg: `O item ${item.numero} está sem descrição de conteúdo.` });
        }
        if (!Number.isFinite(item.quantidade) || item.quantidade < 1) {
          errors.push({ id: "items-table", msg: `O item ${item.numero} deve ter quantidade igual ou superior a 1.` });
        }
        if (!Number.isFinite(item.valorUnitario) || item.valorUnitario < 0) {
          errors.push({ id: "items-table", msg: `O item ${item.numero} possui valor inválido.` });
        }
      });
    }

    if (errors.length > 0) {
      const banner = getEl("validation-banner");
      const list = getEl("validation-list");
      errors.forEach((err) => {
        const li = document.createElement("li");
        li.textContent = err.msg;
        list.appendChild(li);
        const target = getEl(err.id);
        if (target && target.tagName !== "TABLE" && target.tagName !== "BUTTON") {
          target.classList.add("field-invalid");
        }
      });
      banner.classList.remove("hidden");
      banner.scrollIntoView({ behavior: "smooth", block: "center" });
      const firstEl = getEl(errors[0].id);
      if (firstEl && typeof firstEl.focus === "function") {
        firstEl.focus();
      }
      return null;
    }

    return data;
  }

  /* ------------------------------------------------------------------------
     GERACAO DO PDF 1 - ETIQUETA DE ENDERECAMENTO (A4)
     Layout fiel ao modelo EVB com borda de recorte e quadros lado a lado
     ------------------------------------------------------------------------ */
  function drawEtiquetaPage(doc, data, logoInfo, generatedTimestamp) {
    const pageW = 210;
    const pageH = 297;
    const outerMargin = 12;
    const outerX = outerMargin;
    const outerY = outerMargin;
    const outerW = pageW - outerMargin * 2; // 186mm
    const innerPad = 7;
    const contentX = outerX + innerPad;
    const contentW = outerW - innerPad * 2; // 172mm

    let cursorY = outerY + 7;

    // 1. Cabecalho: Logotipo EVB + Guia de Remessa + Data de envio
    let headerH = 14;
    let textStartX = contentX;

    if (logoInfo && logoInfo.dataUrl) {
      const maxLogoH = 13;
      const ratio = logoInfo.width / logoInfo.height;
      const logoH = maxLogoH;
      const logoW = Math.min(28, logoH * ratio);
      doc.addImage(logoInfo.dataUrl, "PNG", contentX, cursorY, logoW, logoH);
      textStartX = contentX + logoW + 4;
      headerH = Math.max(headerH, logoH);
    }

    doc.setTextColor(0, 0, 0);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.text(`GUIA DE REMESSA Nº: ${data.guiaNumero}`, textStartX, cursorY + 8.5);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.text(`Enviado em: ${data.dataBr}`, contentX + contentW, cursorY + 8.5, {
      align: "right"
    });

    cursorY += headerH + 4;

    // 2. Quadro DESTINATARIO
    const destInnerX = contentX + 4;
    const destInnerW = contentW - 8;
    const destLines = [];

    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    const destNameLines = doc.splitTextToSize(data.destinatario.nome, destInnerW);
    const destSiglaLines = data.destinatario.sigla
      ? doc.splitTextToSize(data.destinatario.sigla, destInnerW)
      : [];

    doc.setFont("helvetica", "normal");
    doc.setFontSize(10.5);
    if (data.destinatario.ac) {
      destLines.push(...doc.splitTextToSize(`A/C: ${data.destinatario.ac}`, destInnerW));
    }
    if (data.destinatario.cnpj) {
      destLines.push(...doc.splitTextToSize(`CNPJ: ${data.destinatario.cnpj}`, destInnerW));
    }
    destLines.push(...doc.splitTextToSize(data.destinatario.endereco, destInnerW));
    destLines.push(
      ...doc.splitTextToSize(`${data.destinatario.cidade} - ${data.destinatario.uf}`, destInnerW)
    );
    destLines.push(`CEP: ${data.destinatario.cep}`);

    const destBoxH =
      14 +
      destNameLines.length * 5.6 +
      (destSiglaLines.length ? destSiglaLines.length * 5.4 + 0.8 : 0) +
      destLines.length * 5.2 +
      5;

    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.5);
    doc.rect(contentX, cursorY, contentW, destBoxH);

    // Badge preta "DESTINATARIO" (economica e igual ao modelo EVB)
    doc.setFillColor(0, 0, 0);
    doc.rect(destInnerX, cursorY + 3.5, 42, 7.5, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.text("DESTINATÁRIO", destInnerX + 21, cursorY + 8.8, { align: "center" });

    let dy = cursorY + 17;
    doc.setTextColor(0, 0, 0);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text(destNameLines, destInnerX, dy);
    dy += destNameLines.length * 5.6 + 0.8;

    if (destSiglaLines.length) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(11.5);
      doc.text(destSiglaLines, destInnerX, dy);
      dy += destSiglaLines.length * 5.4 + 0.8;
    }

    doc.setFont("helvetica", "normal");
    doc.setFontSize(10.5);
    doc.text(destLines, destInnerX, dy);

    cursorY += destBoxH + 6;

    // 3. Quadro REMETENTE
    const remInnerX = contentX + 4;
    const remInnerW = contentW - 8;
    const remLines = [];

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.8);
    if (data.remetente.ac) {
      remLines.push(...doc.splitTextToSize(`A/C: ${data.remetente.ac}`, remInnerW));
    }
    remLines.push(...doc.splitTextToSize(data.remetente.endereco, remInnerW));
    const remCityLine = `${data.remetente.cidade} - ${data.remetente.uf}, ${data.remetente.pais}`;
    remLines.push(...doc.splitTextToSize(remCityLine, remInnerW));
    const remCepCnpj = data.remetente.cnpj
      ? `CEP: ${data.remetente.cep}   |   CNPJ: ${data.remetente.cnpj}`
      : `CEP: ${data.remetente.cep}`;
    remLines.push(remCepCnpj);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    const remTitleLines = doc.splitTextToSize(`REMETENTE: ${data.remetente.nome}`, remInnerW);

    const remBoxH = 6 + remTitleLines.length * 5.2 + remLines.length * 4.8 + 4;

    doc.setDrawColor(60, 60, 60);
    doc.setLineWidth(0.35);
    doc.rect(contentX, cursorY, contentW, remBoxH);

    let ry = cursorY + 6.5;
    doc.setTextColor(0, 0, 0);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.text(remTitleLines, remInnerX, ry);
    ry += remTitleLines.length * 5.2 + 0.5;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.8);
    doc.text(remLines, remInnerX, ry);

    cursorY += remBoxH + 9;

    // 4. Dois quadros de advertencia lado a lado (Patrimonio Genetico + Material Botanico)
    const warnGap = 7;
    const warnW = (contentW - warnGap) / 2;
    const leftX = contentX;
    const rightX = contentX + warnW + warnGap;
    const warnH = 82;

    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.45);
    doc.rect(leftX, cursorY, warnW, warnH);
    doc.rect(rightX, cursorY, warnW, warnH);

    // Quadro esquerdo: Patrimonio Genetico
    const leftCenterX = leftX + warnW / 2;
    let ly = cursorY + 10;

    doc.setTextColor(180, 0, 0);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13.5);
    doc.text("ATENÇÃO", leftCenterX, ly, { align: "center" });

    doc.setTextColor(0, 0, 0);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10.5);
    ly += 13;
    doc.text("Permuta de amostra de", leftCenterX, ly, { align: "center" });
    ly += 5.2;
    doc.text("patrimônio genético do Brasil", leftCenterX, ly, { align: "center" });

    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    ly += 12;
    doc.text("MATERIAL BIOLÓGICO SEM VALOR", leftCenterX, ly, { align: "center" });
    ly += 5.5;
    doc.text("COMERCIAL", leftCenterX, ly, { align: "center" });

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    ly += 14;
    doc.text("Regulamentado pela Lei 13.123/2015", leftCenterX, ly, { align: "center" });
    ly += 5.2;
    doc.text("http://mma.gov.br/patrimonio-genetico.html", leftCenterX, ly, { align: "center" });

    // Quadro direito: Material Botanico (PT / EN / FR)
    const rightCenterX = rightX + warnW / 2;
    let wy = cursorY + 8.5;

    doc.setTextColor(0, 0, 0);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.text("Plantas secas para estudos científicos", rightCenterX, wy, { align: "center" });

    wy += 5.5;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text("SEM VALOR COMERCIAL", rightCenterX, wy, { align: "center" });

    wy += 9;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.text("Favor manusear com extremo", rightCenterX, wy, { align: "center" });
    wy += 4.8;
    doc.text("cuidado!", rightCenterX, wy, { align: "center" });

    wy += 9;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.text("This package contains dried herbarium", rightCenterX, wy, { align: "center" });
    wy += 4.6;
    doc.text("(plant) specimens for scientific studies.", rightCenterX, wy, { align: "center" });

    wy += 5.2;
    doc.setFont("helvetica", "bold");
    doc.text("Kindly handle with EXTREME CARE", rightCenterX, wy, { align: "center" });

    wy += 5;
    doc.setFont("helvetica", "normal");
    doc.text("No commercial value", rightCenterX, wy, { align: "center" });

    wy += 9.5;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.3);
    doc.text("DES PLANTES DESSÉCHÉES", rightCenterX, wy, { align: "center" });
    wy += 4.6;
    doc.text("POUR DES ÉTUDES SCIENTIFIQUES", rightCenterX, wy, { align: "center" });

    cursorY += warnH + 8;

    // 5. Rodape com data e hora local de geracao
    const footerY = Math.min(pageH - outerMargin - 4, Math.max(cursorY + 4, 240));
    doc.setDrawColor(140, 140, 140);
    doc.setLineWidth(0.25);
    doc.line(contentX, footerY - 5, contentX + contentW, footerY - 5);

    doc.setTextColor(60, 60, 60);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.2);
    doc.text(generatedTimestamp, contentX + contentW, footerY, { align: "right" });

    // Borda externa da etiqueta (facilita o recorte)
    const outerH = footerY + 5 - outerY;
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.6);
    doc.rect(outerX, outerY, outerW, outerH);
  }

  /* ------------------------------------------------------------------------
     GERACAO DO PDF 2 - DECLARACAO DE CONTEUDO
     Suporta:
       - Modo compacto (meia folha A4, 2 vias por folha com linha de corte)
       - Modo pagina inteira / multipagina (quando muitos itens ou 2 vias desmarcado)
     ------------------------------------------------------------------------ */
  function drawLabeledField(doc, label, value, x, y, maxWidth, fontSize, lineHeight, maxLines) {
    const safeVal = String(value || "");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(fontSize);
    const labelText = `${label} `;
    const labelW = doc.getTextWidth(labelText);
    doc.text(labelText, x, y);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(fontSize);
    if (!safeVal) return 1;

    const firstLineMaxW = Math.max(10, maxWidth - labelW);
    const words = safeVal.split(/\s+/);
    let firstLine = "";
    let idx = 0;

    while (idx < words.length) {
      const candidate = firstLine ? `${firstLine} ${words[idx]}` : words[idx];
      if (doc.getTextWidth(candidate) <= firstLineMaxW) {
        firstLine = candidate;
        idx++;
      } else {
        if (!firstLine) {
          // Palavra unica maior que o espaco restante na primeira linha
          firstLine = words[idx];
          idx++;
        }
        break;
      }
    }

    doc.text(firstLine, x + labelW, y);

    const remainingText = words.slice(idx).join(" ");
    if (!remainingText) return 1;

    let extraLines = doc.splitTextToSize(remainingText, maxWidth);
    if (maxLines && maxLines > 1) {
      extraLines = extraLines.slice(0, maxLines - 1);
    }
    if (extraLines.length > 0) {
      doc.text(extraLines, x, y + lineHeight);
    }
    return 1 + extraLines.length;
  }

  function measureLabeledFieldLines(doc, label, value, maxWidth, fontSize, maxLines) {
    const safeVal = String(value || "");
    if (!safeVal) return 1;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(fontSize);
    const labelW = doc.getTextWidth(`${label} `);
    doc.setFont("helvetica", "normal");
    const firstLineMaxW = Math.max(10, maxWidth - labelW);
    const words = safeVal.split(/\s+/);
    let firstLine = "";
    let idx = 0;
    while (idx < words.length) {
      const candidate = firstLine ? `${firstLine} ${words[idx]}` : words[idx];
      if (doc.getTextWidth(candidate) <= firstLineMaxW) {
        firstLine = candidate;
        idx++;
      } else {
        if (!firstLine) {
          firstLine = words[idx];
          idx++;
        }
        break;
      }
    }
    const remainingText = words.slice(idx).join(" ");
    if (!remainingText) return 1;
    let extraLines = doc.splitTextToSize(remainingText, maxWidth);
    if (maxLines && maxLines > 1) {
      extraLines = extraLines.slice(0, maxLines - 1);
    }
    return 1 + extraLines.length;
  }

  function estimateCompactDeclarationFits(doc, data) {
    // Se tiver muitos itens ou descricoes muito extensas, usa layout completo multipagina
    if (data.itens.length > 4) return false;
    const totalChars = data.itens.reduce((acc, it) => acc + it.conteudo.length, 0);
    if (totalChars > 240) return false;
    if (data.destinatario.endereco.length > 140 || data.destinatario.nome.length > 110) {
      return false;
    }
    return true;
  }

  function drawCompactDeclarationBlock(doc, data, logoInfo, startY, generatedTimestamp) {
    const marginX = 10;
    const boxW = 190;
    const halfW = boxW / 2;
    const innerBorderColor = [155, 155, 155];
    let y = startY;

    doc.setDrawColor(...innerBorderColor);
    doc.setTextColor(0, 0, 0);

    // 1. Cabecalho da Declaracao
    const headH = 8.5;
    doc.setLineWidth(0.3);
    doc.rect(marginX, y, boxW, headH);

    if (logoInfo && logoInfo.dataUrl) {
      const logoH = 6.5;
      const logoW = Math.min(18, logoH * (logoInfo.width / logoInfo.height));
      doc.addImage(logoInfo.dataUrl, "PNG", marginX + 2, y + 1, logoW, logoH);
    }

    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text("DECLARAÇÃO DE CONTEÚDO", marginX + boxW / 2, y + 5.8, { align: "center" });

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.text(`Guia Nº: ${data.guiaNumero}`, marginX + boxW - 2.5, y + 5.6, { align: "right" });

    y += headH;

    // 2. Bloco REMETENTE e DESTINATARIO lado a lado
    const subBarH = 5;
    doc.setFillColor(242, 242, 242);
    doc.setDrawColor(...innerBorderColor);
    doc.setLineWidth(0.25);
    doc.rect(marginX, y, halfW, subBarH, "FD");
    doc.rect(marginX + halfW, y, halfW, subBarH, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.8);
    doc.text("R E M E T E N T E", marginX + halfW / 2, y + 3.6, { align: "center" });
    doc.text("D E S T I N A T Á R I O", marginX + halfW + halfW / 2, y + 3.6, { align: "center" });
    y += subBarH;

    const colPad = 2;
    const textW = halfW - colPad * 2;
    const fieldFont = 7.2;
    const fieldLH = 3.4;

    const remName = data.remetente.ac
      ? `${data.remetente.nome} (A/C: ${data.remetente.ac})`
      : data.remetente.nome;
    const destBaseName = [data.destinatario.nome, data.destinatario.sigla]
      .filter(Boolean)
      .join(" - ");
    const destName = data.destinatario.ac
      ? `${destBaseName} (A/C: ${data.destinatario.ac})`
      : destBaseName;

    const remNameCount = measureLabeledFieldLines(doc, "NOME:", remName, textW, fieldFont, 2);
    const destNameCount = measureLabeledFieldLines(doc, "NOME:", destName, textW, fieldFont, 2);
    const remEndCount = measureLabeledFieldLines(doc, "ENDEREÇO:", data.remetente.endereco, textW, fieldFont, 2);
    const destEndCount = measureLabeledFieldLines(doc, "ENDEREÇO:", data.destinatario.endereco, textW, fieldFont, 2);

    const rowNameH = Math.max(remNameCount, destNameCount) * fieldLH + 2.2;
    const rowEndH = Math.max(remEndCount, destEndCount) * fieldLH + 2.2;
    const rowCityH = 5;
    const rowCepH = 5;

    // Linha NOME
    doc.setDrawColor(...innerBorderColor);
    doc.setLineWidth(0.22);
    doc.rect(marginX, y, halfW, rowNameH);
    doc.rect(marginX + halfW, y, halfW, rowNameH);
    drawLabeledField(doc, "NOME:", remName, marginX + colPad, y + 3.4, textW, fieldFont, fieldLH, 2);
    drawLabeledField(doc, "NOME:", destName, marginX + halfW + colPad, y + 3.4, textW, fieldFont, fieldLH, 2);
    y += rowNameH;

    // Linha ENDERECO
    doc.rect(marginX, y, halfW, rowEndH);
    doc.rect(marginX + halfW, y, halfW, rowEndH);
    drawLabeledField(doc, "ENDEREÇO:", data.remetente.endereco, marginX + colPad, y + 3.4, textW, fieldFont, fieldLH, 2);
    drawLabeledField(doc, "ENDEREÇO:", data.destinatario.endereco, marginX + halfW + colPad, y + 3.4, textW, fieldFont, fieldLH, 2);
    y += rowEndH;

    // Linha CIDADE | UF
    const ufW = 16;
    doc.rect(marginX, y, halfW - ufW, rowCityH);
    doc.rect(marginX + halfW - ufW, y, ufW, rowCityH);
    doc.rect(marginX + halfW, y, halfW - ufW, rowCityH);
    doc.rect(marginX + boxW - ufW, y, ufW, rowCityH);

    drawLabeledField(doc, "CIDADE:", data.remetente.cidade, marginX + colPad, y + 3.5, halfW - ufW - 3, fieldFont, fieldLH, 1);
    drawLabeledField(doc, "UF:", data.remetente.uf, marginX + halfW - ufW + 1.5, y + 3.5, ufW - 2, fieldFont, fieldLH, 1);
    drawLabeledField(doc, "CIDADE:", data.destinatario.cidade, marginX + halfW + colPad, y + 3.5, halfW - ufW - 3, fieldFont, fieldLH, 1);
    drawLabeledField(doc, "UF:", data.destinatario.uf, marginX + boxW - ufW + 1.5, y + 3.5, ufW - 2, fieldFont, fieldLH, 1);
    y += rowCityH;

    // Linha CEP | CNPJ
    const cepW = 35;
    doc.rect(marginX, y, cepW, rowCepH);
    doc.rect(marginX + cepW, y, halfW - cepW, rowCepH);
    doc.rect(marginX + halfW, y, cepW, rowCepH);
    doc.rect(marginX + halfW + cepW, y, halfW - cepW, rowCepH);

    drawLabeledField(doc, "CEP:", data.remetente.cep, marginX + colPad, y + 3.5, cepW - 3, fieldFont, fieldLH, 1);
    if (data.remetente.cnpj) {
      drawLabeledField(doc, "CNPJ:", data.remetente.cnpj, marginX + cepW + colPad, y + 3.5, halfW - cepW - 3, fieldFont, fieldLH, 1);
    }
    drawLabeledField(doc, "CEP:", data.destinatario.cep, marginX + halfW + colPad, y + 3.5, cepW - 3, fieldFont, fieldLH, 1);
    if (data.destinatario.cnpj) {
      drawLabeledField(doc, "CNPJ:", data.destinatario.cnpj, marginX + halfW + cepW + colPad, y + 3.5, halfW - cepW - 3, fieldFont, fieldLH, 1);
    }
    y += rowCepH;

    // 3. Barra IDENTIFICACAO DOS BENS
    doc.setLineWidth(0.25);
    doc.setFillColor(242, 242, 242);
    doc.rect(marginX, y, boxW, subBarH, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.8);
    doc.text("I D E N T I F I C A Ç Ã O   D O S   B E N S", marginX + boxW / 2, y + 3.6, {
      align: "center"
    });
    y += subBarH;

    // 4. Tabela de itens com jsPDF-AutoTable
    const tableBody = data.itens.map((item) => [
      String(item.numero),
      item.conteudo,
      String(item.quantidade),
      formatCurrencyBr(item.valorUnitario),
      formatCurrencyBr(item.total)
    ]);

    doc.autoTable({
      startY: y,
      margin: { left: marginX, right: marginX },
      tableWidth: boxW,
      theme: "grid",
      styles: {
        font: "helvetica",
        fontSize: 7.2,
        cellPadding: { top: 1.4, right: 2, bottom: 1.4, left: 2 },
        textColor: [0, 0, 0],
        lineColor: innerBorderColor,
        lineWidth: 0.2,
        overflow: "linebreak",
        valign: "middle"
      },
      headStyles: {
        fillColor: [250, 250, 250],
        textColor: [0, 0, 0],
        fontStyle: "bold",
        halign: "center"
      },
      columnStyles: {
        0: { cellWidth: 13, halign: "center" },
        1: { cellWidth: 103, halign: "left" },
        2: { cellWidth: 18, halign: "center" },
        3: { cellWidth: 28, halign: "right" },
        4: { cellWidth: 28, halign: "right" }
      },
      head: [["ITEM", "CONTEÚDO", "QUANT.", "VALOR", "TOTAL"]],
      body: tableBody,
      foot: [
        [
          { content: "TOTAIS", colSpan: 2, styles: { halign: "right", fontStyle: "bold" } },
          { content: String(data.totais.quantidade), styles: { halign: "center", fontStyle: "bold" } },
          { content: "-", styles: { halign: "center" } },
          { content: formatCurrencyBr(data.totais.valor), styles: { halign: "right", fontStyle: "bold" } }
        ],
        [
          { content: "PESO TOTAL (kg)", colSpan: 2, styles: { halign: "right", fontStyle: "bold" } },
          { content: data.pesoTotal || "", colSpan: 3, styles: { halign: "left", fillColor: [255, 255, 255] } }
        ]
      ],
      footStyles: {
        fillColor: [228, 228, 228],
        textColor: [0, 0, 0],
        lineColor: innerBorderColor,
        lineWidth: 0.2
      }
    });

    y = doc.lastAutoTable.finalY;

    // 5. Barra DECLARACAO + Texto legal integral
    doc.setDrawColor(...innerBorderColor);
    doc.setLineWidth(0.25);
    doc.setFillColor(242, 242, 242);
    doc.rect(marginX, y, boxW, subBarH, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.8);
    doc.text("D E C L A R A Ç Ã O", marginX + boxW / 2, y + 3.6, { align: "center" });
    y += subBarH;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.8);
    const legalPad = 2.5;
    const legalW = boxW - legalPad * 2;
    const p1Lines = doc.splitTextToSize(`     ${LEGAL_TEXT_P1}`, legalW);
    const p2Lines = doc.splitTextToSize(`     ${LEGAL_TEXT_P2}`, legalW);
    const lineH = 3.1;
    const legalH = (p1Lines.length + p2Lines.length) * lineH + 4.5;

    doc.setLineWidth(0.22);
    doc.rect(marginX, y, boxW, legalH);
    doc.text(p1Lines, marginX + legalPad, y + 3.4);
    doc.text(p2Lines, marginX + legalPad, y + 3.4 + p1Lines.length * lineH + 1.2);
    y += legalH;

    // 6. Data e Assinatura
    const signH = 14;
    const dateColW = 72;
    const signColW = boxW - dateColW;

    doc.rect(marginX, y, dateColW, signH);
    doc.rect(marginX + dateColW, y, signColW, signH);

    drawLabeledField(doc, "Data:", data.dataBr, marginX + 4, y + 8.5, dateColW - 8, 8, 3.6, 1);

    const signCenterX = marginX + dateColW + signColW / 2;
    if (data.assinatura) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      doc.text(data.assinatura, signCenterX, y + 6.5, { align: "center" });
    }
    doc.setDrawColor(110, 110, 110);
    doc.setLineWidth(0.25);
    doc.line(marginX + dateColW + 10, y + 8.8, marginX + boxW - 10, y + 8.8);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.2);
    doc.text("Assinatura do Declarante/Remetente", signCenterX, y + 12.2, { align: "center" });
    y += signH;

    // 7. Observacao legal no rodape
    doc.setDrawColor(...innerBorderColor);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.9);
    const obsLines = doc.splitTextToSize(OBS_TEXT, boxW - 5);
    const obsH = 4 + obsLines.length * 3.1 + 1.5;

    doc.setLineWidth(0.22);
    doc.rect(marginX, y, boxW, obsH);
    doc.text("OBSERVAÇÃO:", marginX + 2.5, y + 3.3);
    doc.setFont("helvetica", "normal");
    doc.text(obsLines, marginX + 2.5, y + 6.5);
    y += obsH;

    // Borda externa reforcada para recorte
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.65);
    doc.rect(marginX, startY, boxW, y - startY);

    // Data/hora de geracao discreta logo abaixo da borda
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.5);
    doc.setTextColor(70, 70, 70);
    doc.text(generatedTimestamp, marginX + boxW, y + 3.2, { align: "right" });
    doc.setTextColor(0, 0, 0);

    return y + 4.5;
  }

  function drawFullDeclarationPages(doc, data, logoInfo, generatedTimestamp) {
    const marginX = 12;
    const boxW = 186;
    const halfW = boxW / 2;
    const pageH = 297;
    const innerBorderColor = [155, 155, 155];
    let y = 12;

    doc.setDrawColor(...innerBorderColor);
    doc.setTextColor(0, 0, 0);

    // 1. Cabecalho formal
    const headH = 12;
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.5);
    doc.rect(marginX, y, boxW, headH);

    if (logoInfo && logoInfo.dataUrl) {
      const logoH = 9.5;
      const logoW = Math.min(24, logoH * (logoInfo.width / logoInfo.height));
      doc.addImage(logoInfo.dataUrl, "PNG", marginX + 3, y + 1.25, logoW, logoH);
    }

    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.text("DECLARAÇÃO DE CONTEÚDO", marginX + boxW / 2, y + 7.8, { align: "center" });

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.text(`Guia de Remessa Nº: ${data.guiaNumero}`, marginX + boxW - 3, y + 7.5, {
      align: "right"
    });
    y += headH;

    // 2. Remetente e Destinatario lado a lado
    const subBarH = 6;
    doc.setDrawColor(...innerBorderColor);
    doc.setFillColor(242, 242, 242);
    doc.setLineWidth(0.25);
    doc.rect(marginX, y, halfW, subBarH, "FD");
    doc.rect(marginX + halfW, y, halfW, subBarH, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.8);
    doc.text("R E M E T E N T E", marginX + halfW / 2, y + 4.3, { align: "center" });
    doc.text("D E S T I N A T Á R I O", marginX + halfW + halfW / 2, y + 4.3, { align: "center" });
    y += subBarH;

    const pad = 2.5;
    const textW = halfW - pad * 2;
    const fieldFont = 8.2;
    const fieldLH = 4;

    const remName = data.remetente.ac
      ? `${data.remetente.nome} - A/C: ${data.remetente.ac}`
      : data.remetente.nome;
    const destBaseName = [data.destinatario.nome, data.destinatario.sigla]
      .filter(Boolean)
      .join(" - ");
    const destName = data.destinatario.ac
      ? `${destBaseName} - A/C: ${data.destinatario.ac}`
      : destBaseName;

    const remNameCount = measureLabeledFieldLines(doc, "NOME:", remName, textW, fieldFont);
    const destNameCount = measureLabeledFieldLines(doc, "NOME:", destName, textW, fieldFont);
    const remEndCount = measureLabeledFieldLines(doc, "ENDEREÇO:", data.remetente.endereco, textW, fieldFont);
    const destEndCount = measureLabeledFieldLines(doc, "ENDEREÇO:", data.destinatario.endereco, textW, fieldFont);

    const rowNameH = Math.max(remNameCount, destNameCount) * fieldLH + 3;
    const rowEndH = Math.max(remEndCount, destEndCount) * fieldLH + 3;
    const rowStdH = 6.2;

    doc.setLineWidth(0.22);
    doc.rect(marginX, y, halfW, rowNameH);
    doc.rect(marginX + halfW, y, halfW, rowNameH);
    drawLabeledField(doc, "NOME:", remName, marginX + pad, y + 4.2, textW, fieldFont, fieldLH);
    drawLabeledField(doc, "NOME:", destName, marginX + halfW + pad, y + 4.2, textW, fieldFont, fieldLH);
    y += rowNameH;

    doc.rect(marginX, y, halfW, rowEndH);
    doc.rect(marginX + halfW, y, halfW, rowEndH);
    drawLabeledField(doc, "ENDEREÇO:", data.remetente.endereco, marginX + pad, y + 4.2, textW, fieldFont, fieldLH);
    drawLabeledField(doc, "ENDEREÇO:", data.destinatario.endereco, marginX + halfW + pad, y + 4.2, textW, fieldFont, fieldLH);
    y += rowEndH;

    const ufW = 18;
    doc.rect(marginX, y, halfW - ufW, rowStdH);
    doc.rect(marginX + halfW - ufW, y, ufW, rowStdH);
    doc.rect(marginX + halfW, y, halfW - ufW, rowStdH);
    doc.rect(marginX + boxW - ufW, y, ufW, rowStdH);
    drawLabeledField(doc, "CIDADE:", data.remetente.cidade, marginX + pad, y + 4.3, halfW - ufW - 4, fieldFont, fieldLH, 1);
    drawLabeledField(doc, "UF:", data.remetente.uf, marginX + halfW - ufW + 2, y + 4.3, ufW - 3, fieldFont, fieldLH, 1);
    drawLabeledField(doc, "CIDADE:", data.destinatario.cidade, marginX + halfW + pad, y + 4.3, halfW - ufW - 4, fieldFont, fieldLH, 1);
    drawLabeledField(doc, "UF:", data.destinatario.uf, marginX + boxW - ufW + 2, y + 4.3, ufW - 3, fieldFont, fieldLH, 1);
    y += rowStdH;

    const cepW = 38;
    doc.rect(marginX, y, cepW, rowStdH);
    doc.rect(marginX + cepW, y, halfW - cepW, rowStdH);
    doc.rect(marginX + halfW, y, cepW, rowStdH);
    doc.rect(marginX + halfW + cepW, y, halfW - cepW, rowStdH);
    drawLabeledField(doc, "CEP:", data.remetente.cep, marginX + pad, y + 4.3, cepW - 4, fieldFont, fieldLH, 1);
    if (data.remetente.cnpj) {
      drawLabeledField(doc, "CNPJ:", data.remetente.cnpj, marginX + cepW + pad, y + 4.3, halfW - cepW - 4, fieldFont, fieldLH, 1);
    }
    drawLabeledField(doc, "CEP:", data.destinatario.cep, marginX + halfW + pad, y + 4.3, cepW - 4, fieldFont, fieldLH, 1);
    if (data.destinatario.cnpj) {
      drawLabeledField(doc, "CNPJ:", data.destinatario.cnpj, marginX + halfW + cepW + pad, y + 4.3, halfW - cepW - 4, fieldFont, fieldLH, 1);
    }
    y += rowStdH;

    // 3. Identificacao dos bens (com paginacao automatica e repeticao de cabecalho)
    doc.setFillColor(242, 242, 242);
    doc.setLineWidth(0.25);
    doc.rect(marginX, y, boxW, subBarH, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.8);
    doc.text("I D E N T I F I C A Ç Ã O   D O S   B E N S", marginX + boxW / 2, y + 4.3, {
      align: "center"
    });
    y += subBarH;

    const tableBody = data.itens.map((item) => [
      String(item.numero),
      item.conteudo,
      String(item.quantidade),
      formatCurrencyBr(item.valorUnitario),
      formatCurrencyBr(item.total)
    ]);

    doc.autoTable({
      startY: y,
      margin: { top: 14, left: marginX, right: marginX, bottom: 18 },
      tableWidth: boxW,
      showHead: "everyPage",
      theme: "grid",
      styles: {
        font: "helvetica",
        fontSize: 8.5,
        cellPadding: { top: 2.2, right: 2.5, bottom: 2.2, left: 2.5 },
        textColor: [0, 0, 0],
        lineColor: innerBorderColor,
        lineWidth: 0.2,
        overflow: "linebreak",
        valign: "middle"
      },
      headStyles: {
        fillColor: [245, 245, 245],
        textColor: [0, 0, 0],
        fontStyle: "bold",
        halign: "center"
      },
      columnStyles: {
        0: { cellWidth: 14, halign: "center" },
        1: { cellWidth: 96, halign: "left" },
        2: { cellWidth: 18, halign: "center" },
        3: { cellWidth: 29, halign: "right" },
        4: { cellWidth: 29, halign: "right" }
      },
      head: [["ITEM", "CONTEÚDO", "QUANT.", "VALOR", "TOTAL"]],
      body: tableBody,
      foot: [
        [
          { content: "TOTAIS", colSpan: 2, styles: { halign: "right", fontStyle: "bold" } },
          { content: String(data.totais.quantidade), styles: { halign: "center", fontStyle: "bold" } },
          { content: "-", styles: { halign: "center" } },
          { content: formatCurrencyBr(data.totais.valor), styles: { halign: "right", fontStyle: "bold" } }
        ],
        [
          { content: "PESO TOTAL (kg)", colSpan: 2, styles: { halign: "right", fontStyle: "bold" } },
          { content: data.pesoTotal || "", colSpan: 3, styles: { halign: "left", fillColor: [255, 255, 255] } }
        ]
      ],
      footStyles: {
        fillColor: [228, 228, 228],
        textColor: [0, 0, 0],
        lineColor: innerBorderColor,
        lineWidth: 0.2
      }
    });

    y = doc.lastAutoTable.finalY + 2;

    const neededFooterBlock = 78;
    if (y + neededFooterBlock > pageH - 14) {
      doc.addPage();
      y = 14;
    }

    // 4. Declaracao legal
    doc.setDrawColor(...innerBorderColor);
    doc.setFillColor(242, 242, 242);
    doc.setLineWidth(0.25);
    doc.rect(marginX, y, boxW, subBarH, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.8);
    doc.text("D E C L A R A Ç Ã O", marginX + boxW / 2, y + 4.3, { align: "center" });
    y += subBarH;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.2);
    const legalPad = 3.5;
    const legalW = boxW - legalPad * 2;
    const p1Lines = doc.splitTextToSize(`      ${LEGAL_TEXT_P1}`, legalW);
    const p2Lines = doc.splitTextToSize(`      ${LEGAL_TEXT_P2}`, legalW);
    const lineH = 4;
    const legalH = (p1Lines.length + p2Lines.length) * lineH + 7;

    doc.setLineWidth(0.22);
    doc.rect(marginX, y, boxW, legalH);
    doc.text(p1Lines, marginX + legalPad, y + 4.8);
    doc.text(p2Lines, marginX + legalPad, y + 4.8 + p1Lines.length * lineH + 2);
    y += legalH;

    // 5. Data e Assinatura
    const signH = 18;
    const dateColW = 70;
    const signColW = boxW - dateColW;

    doc.rect(marginX, y, dateColW, signH);
    doc.rect(marginX + dateColW, y, signColW, signH);

    drawLabeledField(doc, "Data:", data.dataBr, marginX + 5, y + 10.5, dateColW - 10, 9.2, 4, 1);

    const signCenterX = marginX + dateColW + signColW / 2;
    if (data.assinatura) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.2);
      doc.text(data.assinatura, signCenterX, y + 8.5, { align: "center" });
    }
    doc.setDrawColor(110, 110, 110);
    doc.setLineWidth(0.28);
    doc.line(marginX + dateColW + 12, y + 11.2, marginX + boxW - 12, y + 11.2);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.2);
    doc.text("Assinatura do Declarante/Remetente", signCenterX, y + 15.2, { align: "center" });
    y += signH;

    // 6. Observacao legal
    doc.setDrawColor(...innerBorderColor);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    const obsLines = doc.splitTextToSize(OBS_TEXT, boxW - 6);
    const obsH = 5.5 + obsLines.length * 3.8 + 2;

    doc.setLineWidth(0.25);
    doc.rect(marginX, y, boxW, obsH);
    doc.text("OBSERVAÇÃO:", marginX + 3, y + 4.5);
    doc.setFont("helvetica", "normal");
    doc.text(obsLines, marginX + 3, y + 8.5);
    y += obsH;

    // Rodape com data/hora de geracao
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(70, 70, 70);
    doc.text(generatedTimestamp, marginX + boxW, Math.min(pageH - 7, y + 5), { align: "right" });
    doc.setTextColor(0, 0, 0);
  }

  function drawDeclaracaoPages(doc, data, logoInfo, generatedTimestamp) {
    const canFitCompact = estimateCompactDeclarationFits(doc, data);

    if (data.duasVias && canFitCompact) {
      // Primeira via na metade superior da folha A4
      const endY1 = drawCompactDeclarationBlock(doc, data, logoInfo, 8, generatedTimestamp);

      // Linha pontilhada de corte no meio da folha A4
      const cutY = Math.max(endY1 + 2.5, 148.5);
      if (cutY + 132 <= 295) {
        doc.setDrawColor(110, 110, 110);
        doc.setLineWidth(0.3);
        if (typeof doc.setLineDashPattern === "function") {
          doc.setLineDashPattern([2.5, 2], 0);
        }
        doc.line(8, cutY, 202, cutY);
        if (typeof doc.setLineDashPattern === "function") {
          doc.setLineDashPattern([], 0);
        }
        doc.setFont("helvetica", "normal");
        doc.setFontSize(6.5);
        doc.setTextColor(100, 100, 100);
        doc.text("Recorte aqui", 105, cutY - 1, { align: "center" });

        // Segunda via na metade inferior da folha A4
        drawCompactDeclarationBlock(doc, data, logoInfo, cutY + 4, generatedTimestamp);
      }
      return;
    }

    if (!data.duasVias && canFitCompact) {
      // Uma via compacta (meia folha A4) pronta para recorte
      drawCompactDeclarationBlock(doc, data, logoInfo, 10, generatedTimestamp);
      return;
    }

    // Caso tenha muitos itens ou textos longos, usa layout completo multipagina
    drawFullDeclarationPages(doc, data, logoInfo, generatedTimestamp);
  }

  /* ------------------------------------------------------------------------
     Controladores de geracao dos 3 arquivos PDF
     ------------------------------------------------------------------------ */
  function createJsPdfInstance() {
    if (!window.jspdf || !window.jspdf.jsPDF) {
      alert(
        "A biblioteca jsPDF não foi carregada. Verifique sua conexão com a internet e recarregue a página."
      );
      return null;
    }
    return new window.jspdf.jsPDF({
      orientation: "portrait",
      unit: "mm",
      format: "a4",
      compress: true
    });
  }

  async function handleGenerateEtiqueta() {
    const data = validateForm();
    if (!data) return;

    const doc = createJsPdfInstance();
    if (!doc) return;

    const logoInfo = await loadLogoDataUrl();
    const generatedTimestamp = getCurrentTimestampBr();
    drawEtiquetaPage(doc, data, logoInfo, generatedTimestamp);

    const safeGuia = sanitizeFilenamePart(data.guiaNumero);
    doc.save(`EVB_Etiqueta_Enderecamento_${safeGuia}.pdf`);
  }

  async function handleGenerateDeclaracao() {
    const data = validateForm();
    if (!data) return;

    const doc = createJsPdfInstance();
    if (!doc) return;

    const logoInfo = await loadLogoDataUrl();
    const generatedTimestamp = getCurrentTimestampBr();
    drawDeclaracaoPages(doc, data, logoInfo, generatedTimestamp);

    const safeGuia = sanitizeFilenamePart(data.guiaNumero);
    doc.save(`EVB_Declaracao_Conteudo_${safeGuia}.pdf`);
  }

  async function handleGenerateCompleto() {
    const data = validateForm();
    if (!data) return;

    const doc = createJsPdfInstance();
    if (!doc) return;

    const logoInfo = await loadLogoDataUrl();
    const generatedTimestamp = getCurrentTimestampBr();

    // Pagina 1: Etiqueta de enderecamento
    drawEtiquetaPage(doc, data, logoInfo, generatedTimestamp);

    // Pagina 2+: Declaracao de conteudo (sempre em pagina separada)
    doc.addPage();
    drawDeclaracaoPages(doc, data, logoInfo, generatedTimestamp);

    const safeGuia = sanitizeFilenamePart(data.guiaNumero);
    doc.save(`EVB_Remessa_Completa_${safeGuia}.pdf`);
  }

  /* ------------------------------------------------------------------------
     Limpeza de campos / Nova remessa
     ------------------------------------------------------------------------ */
  function clearRecipientFields() {
    getEl("dest-nome").value = "";
    getEl("dest-sigla").value = "";
    getEl("dest-ac").value = "";
    getEl("dest-cnpj").value = "";
    getEl("dest-endereco").value = "";
    getEl("dest-cidade").value = "";
    getEl("dest-uf").value = "";
    getEl("dest-cep").value = "";
  }

  function handleNovaRemessa() {
    const confirmed = window.confirm(
      "Deseja limpar os dados da remessa atual (número da guia, destinatário, itens e assinatura) para iniciar uma nova remessa?"
    );
    if (!confirmed) return;

    getEl("guia-numero").value = "";
    getEl("declaracao-data").value = getTodayIsoLocal();
    getEl("declaracao-peso").value = "";
    getEl("declaracao-assinatura").value = "";
    clearRecipientFields();
    resetDefaultItems();
    clearValidationUI();
    updatePreviews();
    getEl("guia-numero").focus();
  }

  function handleLimparDestinatario() {
    const confirmed = window.confirm(
      "Deseja limpar apenas os campos do destinatário?"
    );
    if (!confirmed) return;

    clearRecipientFields();
    clearValidationUI();
    updatePreviews();
    getEl("dest-nome").focus();
  }

  /* ------------------------------------------------------------------------
     Alternancia das abas de pre-visualizacao
     ------------------------------------------------------------------------ */
  function setupPreviewTabs() {
    const tabs = document.querySelectorAll(".preview-tab");
    tabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        const targetId = tab.getAttribute("data-target");
        tabs.forEach((t) => {
          t.classList.remove("active");
          t.setAttribute("aria-selected", "false");
        });
        document.querySelectorAll(".preview-panel").forEach((panel) => {
          panel.classList.remove("active");
        });
        tab.classList.add("active");
        tab.setAttribute("aria-selected", "true");
        const targetPanel = getEl(targetId);
        if (targetPanel) {
          targetPanel.classList.add("active");
        }
      });
    });
  }

  /* ------------------------------------------------------------------------
     Vinculacao de eventos e mascaras
     ------------------------------------------------------------------------ */
  function setupEventListeners() {
    // Mascaras de CEP
    ["dest-cep", "rem-cep"].forEach((id) => {
      const el = getEl(id);
      el.addEventListener("input", (e) => {
        e.target.value = formatCepMask(e.target.value);
        updatePreviews();
      });
    });

    // Mascaras de CNPJ
    ["dest-cnpj", "rem-cnpj"].forEach((id) => {
      const el = getEl(id);
      el.addEventListener("input", (e) => {
        e.target.value = formatCnpjMask(e.target.value);
        updatePreviews();
      });
    });

    // Peso total (permite numeros, virgula e ponto, sem negativo)
    getEl("declaracao-peso").addEventListener("input", (e) => {
      const sanitized = e.target.value.replace(/[^0-9,.]/g, "");
      if (sanitized !== e.target.value) {
        e.target.value = sanitized;
      }
      updatePreviews();
    });

    // Demais campos atualizam a pre-visualizacao em tempo real
    const liveFields = [
      "guia-numero",
      "declaracao-data",
      "declaracao-assinatura",
      "opt-duas-vias",
      "dest-nome",
      "dest-sigla",
      "dest-ac",
      "dest-endereco",
      "dest-cidade",
      "dest-uf",
      "rem-nome",
      "rem-ac",
      "rem-endereco",
      "rem-cidade",
      "rem-uf",
      "rem-pais"
    ];

    liveFields.forEach((id) => {
      const el = getEl(id);
      if (!el) return;
      const evt = el.tagName === "SELECT" || el.type === "checkbox" || el.type === "date"
        ? "change"
        : "input";
      el.addEventListener(evt, () => {
        el.classList.remove("field-invalid");
        updatePreviews();
      });
    });

    // Botoes de acao
    getEl("btn-add-item").addEventListener("click", () => {
      itemsState.push({
        conteudo: "",
        quantidade: 1,
        valorUnitario: 0
      });
      renderItemsTable();
      updatePreviews();
      const textareas = document.querySelectorAll("#items-tbody textarea");
      if (textareas.length) {
        textareas[textareas.length - 1].focus();
      }
    });

    getEl("btn-restaurar-remetente").addEventListener("click", () => {
      fillDefaultSender();
      updatePreviews();
    });

    getEl("btn-nova-remessa").addEventListener("click", handleNovaRemessa);
    getEl("btn-limpar-destinatario").addEventListener("click", handleLimparDestinatario);

    getEl("btn-pdf-etiqueta").addEventListener("click", handleGenerateEtiqueta);
    getEl("btn-pdf-declaracao").addEventListener("click", handleGenerateDeclaracao);
    getEl("btn-pdf-completo").addEventListener("click", handleGenerateCompleto);
  }

  /* ------------------------------------------------------------------------
     Inicializacao da ferramenta
     ------------------------------------------------------------------------ */
  function init() {
    fillDefaultSender();
    getEl("declaracao-data").value = getTodayIsoLocal();
    getEl("declaracao-assinatura").value = "";
    resetDefaultItems();
    setupPreviewTabs();
    setupEventListeners();
    updatePreviews();
  }

  document.addEventListener("DOMContentLoaded", init);
})();

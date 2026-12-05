let count = 0;

function formatDate() {
  const months = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
  const date = new Date();
  return `г. Смоленск, ${date.getDate()} ${months[date.getMonth()]} ${date.getFullYear()} г.`;
}

function setDefaults() {
  document.getElementById("citydate").value = formatDate();
}

function addRow() {
  const tbody = document.querySelector("#table tbody");
  const row = document.createElement("tr");
  const indexCell = document.createElement("td");
  const nameCell = document.createElement("td");
  const priceCell = document.createElement("td");
  const quantityCell = document.createElement("td");
  const sumCell = document.createElement("td");
  const actionCell = document.createElement("td");
  const name = document.createElement("input");
  const price = document.createElement("input");
  const quantity = document.createElement("input");
  const remove = document.createElement("button");

  count += 1;
  indexCell.textContent = String(count);
  name.type = "text";
  name.setAttribute("aria-label", `Наименование товара ${count}`);
  price.type = quantity.type = "number";
  price.min = quantity.min = "0";
  price.step = "0.01";
  quantity.step = "1";
  price.value = "0";
  quantity.value = "1";
  price.setAttribute("aria-label", `Цена товара ${count}`);
  quantity.setAttribute("aria-label", `Количество товара ${count}`);
  price.addEventListener("input", () => calc(price));
  quantity.addEventListener("input", () => calc(quantity));
  sumCell.className = "sum";
  sumCell.textContent = "0.00";
  remove.type = "button";
  remove.textContent = "Удалить";
  remove.setAttribute("aria-label", `Удалить товар ${count}`);
  remove.addEventListener("click", () => removeRow(remove));

  nameCell.appendChild(name);
  priceCell.appendChild(price);
  quantityCell.appendChild(quantity);
  actionCell.appendChild(remove);
  row.append(indexCell, nameCell, priceCell, quantityCell, sumCell, actionCell);
  tbody.appendChild(row);
}

function removeRow(button) {
  button.closest("tr")?.remove();
  updateNumbers();
}

function updateNumbers() {
  const rows = document.querySelectorAll("#table tbody tr");
  rows.forEach((row, i) => {
    const number = i + 1;
    row.children[0].textContent = String(number);
    row.querySelector('input[type="text"]')?.setAttribute("aria-label", `Наименование товара ${number}`);
    const inputs = row.querySelectorAll('input[type="number"]');
    inputs[0]?.setAttribute("aria-label", `Цена товара ${number}`);
    inputs[1]?.setAttribute("aria-label", `Количество товара ${number}`);
    row.querySelector("button")?.setAttribute("aria-label", `Удалить товар ${number}`);
  });
  count = rows.length;
}

function calc(input) {
  const row = input.closest("tr");
  const price = Number(row.children[2].querySelector("input").value) || 0;
  const quantity = Number(row.children[3].querySelector("input").value) || 0;
  row.querySelector(".sum").textContent = (price * quantity).toFixed(2);
}

function markdownCell(value) {
  return String(value).replace(/[\r\n]+/g, " ").replace(/\|/g, "\\|").trim();
}

function generate() {
  const title = document.getElementById("title").value;
  const citydate = document.getElementById("citydate").value;
  const details = document.getElementById("details").value;
  const text = document.getElementById("text").value;
  const sign = document.getElementById("sign").value;
  const rows = document.querySelectorAll("#table tbody tr");

  let markdown = `${title}\n\n**${citydate}**\n\n${details}\n\n${text}\n\n`;
  markdown += `| № | Наименование | Цена | Кол-во | Сумма |\n|---|--------------|------|--------|-------|\n`;
  let total = 0;
  rows.forEach((row, index) => {
    const name = markdownCell(row.children[1].querySelector("input").value);
    const price = Number(row.children[2].querySelector("input").value) || 0;
    const quantity = Number(row.children[3].querySelector("input").value) || 0;
    const sum = price * quantity;
    total += sum;
    markdown += `| ${index + 1} | ${name} | ${price.toFixed(2)} | ${quantity} | ${sum.toFixed(2)} |\n`;
  });
  markdown += `\n**Итого: ${total.toFixed(2)} руб.**\n\n${sign}`;
  document.getElementById("output").value = markdown;
}

async function copyText() {
  const output = document.getElementById("output");
  const status = document.getElementById("copyStatus");
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(output.value);
    } else {
      output.select();
      if (!document.execCommand("copy")) throw new Error("Clipboard is unavailable");
    }
    status.textContent = "Скопировано в буфер обмена.";
  } catch {
    status.textContent = "Не удалось скопировать. Выделите текст и скопируйте вручную.";
  }
}

function clearAll() {
  document.getElementById("output").value = "";
  document.querySelector("#table tbody").replaceChildren();
  document.getElementById("copyStatus").textContent = "";
  count = 0;
}

setDefaults();

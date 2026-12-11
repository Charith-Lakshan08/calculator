// Browser-only regression checks; no test framework or package is required.
// From the calculator's DevTools console, while online:
// const tests = await import('./tests/responsive.browser.mjs');
// await tests.runResponsiveTests();
// Frames use fresh calculator instances and do not edit the parent calculation.
export async function runResponsiveTests() {
  const viewports = [
    [320, 568], [375, 667], [430, 932], [768, 1024], [1024, 768],
    [1280, 800], [1920, 1080], [568, 320], [667, 375], [932, 430],
    [399, 800], [400, 800], [401, 800], [719, 800], [720, 800], [721, 800]
  ];
  const results = [];
  const frame = document.createElement('iframe');
  frame.title = 'Temporary InfiniCalc responsive test';
  frame.style.cssText = 'position:fixed;inset:0 auto auto 0;border:0;z-index:2147483647';
  const appURL = new URL('../', import.meta.url);
  try {
    for (const [width, height] of viewports) {
      frame.style.width = width + 'px';
      frame.style.height = height + 'px';
      const loaded = new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Responsive test frame did not load.')), 15000);
        frame.onload = () => { clearTimeout(timer); resolve(); };
      });
      frame.src = appURL.href;
      if (!frame.isConnected) document.body.append(frame);
      await loaded;
      const page = frame.contentWindow;
      const doc = frame.contentDocument;
      await doc.fonts.ready;
      const controls = [...doc.querySelectorAll('#calculator button, #calculator select')];
      const boxes = controls.map(node => node.getBoundingClientRect());
      const name = node => node.getAttribute('aria-label') || node.textContent.trim();
      const record = (test, passed, detail = []) => results.push({ viewport: width + 'x' + height, test, passed, detail });
      record('No horizontal page overflow', doc.documentElement.scrollWidth <= page.innerWidth);
      const small = controls.filter((node, i) => boxes[i].width < 23.99 || boxes[i].height < 23.99).map(name);
      record('Every calculator control has a 24px target', small.length === 0, small);
      const canvas = doc.createElement('canvas').getContext('2d');
      const clipped = [...doc.querySelectorAll('.key-menu-select, .control-keypad button')].filter(node => {
        const style = page.getComputedStyle(node);
        canvas.font = [style.fontStyle, style.fontWeight, style.fontSize, style.fontFamily].join(' ');
        const text = node.options ? node.options[node.selectedIndex].textContent : node.textContent.trim();
        const needed = canvas.measureText(text).width +
          parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
        return needed > node.clientWidth;
      }).map(name);
      record('Control labels fit without clipping', clipped.length === 0, clipped);
      const overlaps = [];
      for (let i = 0; i < boxes.length; i++) {
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i], b = boxes[j];
          if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
              Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) overlaps.push([name(controls[i]), name(controls[j])]);
        }
      }
      record('Primary keys and alternate menus do not overlap', overlaps.length === 0, overlaps);
      const casing = doc.getElementById('calculator').getBoundingClientRect();
      const outside = controls.filter((node, i) => boxes[i].left < casing.left || boxes[i].right > casing.right + 1 ||
        boxes[i].top < casing.top || boxes[i].bottom > casing.bottom + 1).map(name);
      record('Every control stays inside the casing', outside.length === 0, outside);
      record('The LCD retains readable height', doc.querySelector('.display-panel').getBoundingClientRect().height >= 144);
      page.calculatorModes.selectMode('equations');
      const choices = [...doc.querySelectorAll('.lcd-menu-row')];
      const smallChoices = choices.filter(node => {
        const box = node.getBoundingClientRect();
        return box.width < 23.99 || box.height < 23.99;
      }).map(node => node.textContent);
      record('Scientific menu choices have 24px targets', choices.length > 0 && smallChoices.length === 0, smallChoices);
    }
  } finally {
    frame.remove();
  }
  console.table(results.map(({ viewport, test, passed }) => ({ viewport, test, passed })));
  return results;
}

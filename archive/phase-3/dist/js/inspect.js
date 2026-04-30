document.addEventListener('DOMContentLoaded', () => {
  for (const button of document.querySelectorAll('.toggle-raw')) {
    button.addEventListener('click', () => {
      const id = button.getAttribute('data-target');
      const target = id ? document.getElementById(id) : null;
      if (!target) return;
      target.classList.toggle('pre-hidden');
    });
  }
});

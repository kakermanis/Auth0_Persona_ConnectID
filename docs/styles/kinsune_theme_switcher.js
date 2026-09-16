// Toggle theme function
function toggleTheme(themeName) {
  document.documentElement.setAttribute('data-theme', themeName);
  localStorage.setItem('theme', themeName);
}

// Example usage: toggleTheme('dark') or toggleTheme('light')
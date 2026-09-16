const fs = require('fs');
const path = require('path');
const { PNG } = require('pngjs');

const catalogDir = 'public/images/catalog';

function analyzeImage(filePath) {
  return new Promise((resolve, reject) => {
    fs.createReadStream(filePath)
      .pipe(new PNG())
      .on('parsed', function() {
        // Calculate image statistics
        const pixels = this.data;
        const uniquePixels = new Set();
        const rgbSamples = [];
        
        // Sample every 100th pixel to get a sense of color variation
        for (let i = 0; i < pixels.length; i += 400) {
          const r = pixels[i];
          const g = pixels[i + 1];
          const b = pixels[i + 2];
          const a = pixels[i + 3];
          uniquePixels.add(`${r},${g},${b},${a}`);
          if (rgbSamples.length < 5) {
            rgbSamples.push({ r, g, b, a });
          }
        }
        
        resolve({
          dimensions: `${this.width}x${this.height}`,
          uniqueColors: uniquePixels.size,
          samples: rgbSamples
        });
      })
      .on('error', reject);
  });
}

async function main() {
  const pngs = fs.readdirSync(catalogDir)
    .filter(f => f.endsWith('.png'))
    .sort();
  
  console.log('PNG Content Analysis:');
  console.log('====================\n');
  
  for (const png of pngs) {
    const filePath = path.join(catalogDir, png);
    try {
      const info = await analyzeImage(filePath);
      console.log(`${png}`);
      console.log(`  Dimensions: ${info.dimensions}`);
      console.log(`  Unique Colors (sampled): ${info.uniqueColors}`);
      console.log('');
    } catch (err) {
      console.log(`${png}: Error - ${err.message}`);
    }
  }
}

main().catch(console.error);

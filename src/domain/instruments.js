export const stocks = [
  { symbol: 'RELIANCE', name: 'Reliance Industries', sector: 'Energy', color: 'amber', samplePrice: 1428.60 },
  { symbol: 'TCS', name: 'Tata Consultancy Services', sector: 'Technology', color: 'blue', samplePrice: 3412.30 },
  { symbol: 'HDFCBANK', name: 'HDFC Bank', sector: 'Banking', color: 'red', samplePrice: 964.80 },
  { symbol: 'INFY', name: 'Infosys', sector: 'Technology', color: 'cyan', samplePrice: 1597.45 },
  { symbol: 'ICICIBANK', name: 'ICICI Bank', sector: 'Banking', color: 'amber', samplePrice: 1286.10 },
  { symbol: 'SBIN', name: 'State Bank of India', sector: 'Banking', color: 'cyan', samplePrice: 816.25 },
  { symbol: 'BHARTIARTL', name: 'Bharti Airtel', sector: 'Telecom', color: 'red', samplePrice: 1849.80 },
  { symbol: 'ITC', name: 'ITC Limited', sector: 'Consumer goods', color: 'blue', samplePrice: 415.75 },
  { symbol: 'LT', name: 'Larsen & Toubro', sector: 'Industrials', color: 'amber', samplePrice: 3532.70 },
  { symbol: 'SUNPHARMA', name: 'Sun Pharmaceutical', sector: 'Healthcare', color: 'blue', samplePrice: 1698.30 },
  { symbol: 'MARUTI', name: 'Maruti Suzuki India', sector: 'Automotive', color: 'red', samplePrice: 12716.50 },
  { symbol: 'ASIANPAINT', name: 'Asian Paints', sector: 'Consumer goods', color: 'blue', samplePrice: 2316.40 },
];

export const stockBySymbol = Object.fromEntries(stocks.map(stock => [stock.symbol, stock]));

export const featuredFunds = [
  { schemeCode: 120503, schemeName: 'Axis ELSS Tax Saver Fund - Direct Plan - Growth' },
  { schemeCode: 122639, schemeName: 'Parag Parikh Flexi Cap Fund - Direct Plan - Growth' },
  { schemeCode: 119062, schemeName: 'HDFC Aggressive Hybrid Fund - Direct Plan - Growth' },
];

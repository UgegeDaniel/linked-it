// Starter content for adult learners. Original questions, written for linkedIt.
// Each subject has four topics with a short study note, and three questions per topic.

export interface SeedQuestion {
  topic: string;
  prompt: string;
  options: [string, string, string, string];
  /** A, B, C or D */
  answer: 'A' | 'B' | 'C' | 'D';
  explanation: string;
}

export interface SeedSubject {
  id: string;
  name: string;
  shortName: string;
  blurb: string;
  topics: { id: string; name: string; notes: string }[];
  questions: SeedQuestion[];
}

export const adultSubjects: SeedSubject[] = [
  {
    id: 'data',
    name: 'Data Analysis',
    shortName: 'Data',
    blurb: 'SQL, Excel, pandas, dashboards',
    topics: [
      {
        id: 'sql-grouping',
        name: 'SQL grouping',
        notes:
          'COUNT(*) counts rows. COUNT(column) counts only the non-empty values in that column. WHERE filters rows before grouping; HAVING filters groups after they are formed.',
      },
      {
        id: 'sql-joins',
        name: 'SQL joins',
        notes:
          'INNER JOIN keeps only rows that match in both tables. LEFT JOIN keeps every row from the left table and fills the right side with NULL where nothing matches.',
      },
      {
        id: 'excel-lookups',
        name: 'Excel lookups',
        notes:
          'XLOOKUP(value, lookup range, return range) finds an exact match by default and can return from any column. VLOOKUP needs FALSE as its last argument for an exact match and only looks to the right.',
      },
      {
        id: 'pandas-basics',
        name: 'pandas basics',
        notes:
          "df[df['price'] > 100] keeps matching rows. df.groupby('region')['sales'].sum() gives one total per region. df.isna().sum() counts missing values in each column.",
      },
    ],
    questions: [
      {
        topic: 'sql-grouping',
        prompt: 'Which clause keeps only the groups whose total sales are above 1,000?',
        options: ['WHERE total > 1000', 'HAVING SUM(sales) > 1000', 'GROUP BY sales > 1000', 'ORDER BY SUM(sales) DESC'],
        answer: 'B',
        explanation: 'HAVING filters groups after GROUP BY has formed them. WHERE runs earlier, on single rows, so it cannot see group totals.',
      },
      {
        topic: 'sql-grouping',
        prompt: 'A table has 10 rows, and the email column is empty (NULL) in 3 of them. What does SELECT COUNT(email) return?',
        options: ['10', '7', '3', '0'],
        answer: 'B',
        explanation: 'COUNT(column) skips NULLs, so it counts the 7 rows that have an email. COUNT(*) would return 10.',
      },
      {
        topic: 'sql-grouping',
        prompt: 'A query uses WHERE, GROUP BY, HAVING and ORDER BY. Which of them is applied first?',
        options: ['HAVING', 'WHERE', 'ORDER BY', 'GROUP BY'],
        answer: 'B',
        explanation: 'The logical order is FROM, WHERE, GROUP BY, HAVING, SELECT, ORDER BY. Rows are filtered before they are grouped.',
      },
      {
        topic: 'sql-joins',
        prompt: 'The customers table has 5 rows. 3 of those customers have exactly one order each. How many rows does customers LEFT JOIN orders return?',
        options: ['3', '5', '8', '15'],
        answer: 'B',
        explanation: 'LEFT JOIN keeps all 5 customers: 3 rows with their order, and 2 rows with NULL order columns.',
      },
      {
        topic: 'sql-joins',
        prompt: 'Which join returns only the rows that have a match in both tables?',
        options: ['LEFT JOIN', 'FULL OUTER JOIN', 'INNER JOIN', 'CROSS JOIN'],
        answer: 'C',
        explanation: 'INNER JOIN drops rows without a match on either side. The outer joins keep unmatched rows; CROSS JOIN pairs every row with every row.',
      },
      {
        topic: 'sql-joins',
        prompt: 'After customers LEFT JOIN orders, which condition finds customers who have never ordered?',
        options: ['WHERE orders.id IS NULL', 'WHERE orders.id = 0', 'HAVING COUNT(*) = 0', 'WHERE customers.id IS NULL'],
        answer: 'A',
        explanation: 'Customers with no match get NULL in every orders column, so orders.id IS NULL picks them out. NULL is never equal to 0.',
      },
      {
        topic: 'excel-lookups',
        prompt: 'What does =XLOOKUP("K2", A2:A100, C2:C100) return?',
        options: [
          'The row number where "K2" appears',
          'The value in column C on the row where column A is "K2"',
          'The value in column A',
          'TRUE if "K2" exists',
        ],
        answer: 'B',
        explanation: 'XLOOKUP searches the first range for the value and returns the matching cell from the second range.',
      },
      {
        topic: 'excel-lookups',
        prompt: 'In =VLOOKUP(E2, A:D, 3, FALSE), what does FALSE do?',
        options: ['Returns the third column', 'Asks for an exact match', 'Sorts the table first', 'Ignores blank cells'],
        answer: 'B',
        explanation: 'The last argument is the match type. FALSE means exact match; TRUE or leaving it out means an approximate match on sorted data.',
      },
      {
        topic: 'excel-lookups',
        prompt: 'Which of these can VLOOKUP not do on its own?',
        options: [
          'Find an exact match',
          'Return a value from a column to the left of the lookup column',
          'Look up text',
          'Look up numbers',
        ],
        answer: 'B',
        explanation: 'VLOOKUP always searches the first column of its range and returns from columns to its right. XLOOKUP or INDEX/MATCH can look left.',
      },
      {
        topic: 'pandas-basics',
        prompt: 'Which line keeps only the rows where price is above 100?',
        options: ['df.filter(price > 100)', "df[df['price'] > 100]", "df.where('price' > 100)", "df.loc['price' > 100]"],
        answer: 'B',
        explanation: "df['price'] > 100 builds a True/False mask, and indexing the frame with it keeps the True rows.",
      },
      {
        topic: 'pandas-basics',
        prompt: "What does df.groupby('region')['sales'].sum() return?",
        options: ['One sales total per region', 'The total of all sales', 'Each region’s sales as a list', 'The number of regions'],
        answer: 'A',
        explanation: 'groupby splits the rows by region and sum() adds up sales within each group, giving a Series indexed by region.',
      },
      {
        topic: 'pandas-basics',
        prompt: 'How do you count the missing values in each column of df?',
        options: ['df.count()', 'df.isna().sum()', 'df.dropna()', 'df.nunique()'],
        answer: 'B',
        explanation: 'isna() marks missing cells as True, and sum() adds the Trues per column. count() gives the non-missing values instead.',
      },
    ],
  },
  {
    id: 'web',
    name: 'Web Development',
    shortName: 'Web Dev',
    blurb: 'HTML, CSS, JavaScript, React',
    topics: [
      {
        id: 'html-css',
        name: 'HTML and CSS',
        notes:
          'display: flex lays children out in a row by default. With box-sizing: border-box, width includes padding and border. Icon-only buttons need an aria-label so screen readers can name them.',
      },
      {
        id: 'js-basics',
        name: 'JavaScript basics',
        notes:
          'const stops a variable being reassigned. map() returns a new array. typeof null is "object", a long-standing quirk. Decimal sums like 0.1 + 0.2 are not exact.',
      },
      {
        id: 'react-state',
        name: 'React state',
        notes:
          'In React, changing state re-renders the component. Never change state directly; use its setter. When the new value depends on the old one, pass a function: setCount(c => c + 1).',
      },
      {
        id: 'react-lists',
        name: 'React lists and keys',
        notes:
          'Give each item in a list a key that is stable and unique, such as its database id. React uses keys to match items between renders.',
      },
    ],
    questions: [
      {
        topic: 'react-state',
        prompt: 'What happens if you change React state directly, for example state.count = 5?',
        options: ['The component re-renders', 'Nothing re-renders', 'React throws an error', 'The page reloads'],
        answer: 'B',
        explanation: 'React only re-renders when the setter is called, so the screen keeps showing the old value.',
      },
      {
        topic: 'react-state',
        prompt: 'count is 0. A click handler calls setCount(count + 1) twice. What is count after the re-render?',
        options: ['0', '1', '2', '3'],
        answer: 'B',
        explanation: 'Both calls read the same count of 0, so both set it to 1. setCount(c => c + 1) twice would give 2.',
      },
      {
        topic: 'react-state',
        prompt: 'Which line safely adds 1 to state based on its previous value?',
        options: ['setCount(count++)', 'setCount(c => c + 1)', 'count = count + 1', 'setCount = count + 1'],
        answer: 'B',
        explanation: 'An updater function receives the latest value, so it stays correct even when updates are batched.',
      },
      {
        topic: 'react-lists',
        prompt: 'Why does React ask for a key on each list item?',
        options: [
          'To style the items',
          'To match items between renders so the right ones update',
          'To sort the list',
          'Keys are optional and do nothing',
        ],
        answer: 'B',
        explanation: 'Keys tell React which item is which, so it can keep state and DOM nodes with the right item when the list changes.',
      },
      {
        topic: 'react-lists',
        prompt: 'Which is the best key for a list of users loaded from a database?',
        options: ['The array index', 'Math.random()', 'The user’s id', 'The user’s name'],
        answer: 'C',
        explanation: 'An id is stable and unique. Indexes shift when items move, random values change every render, and names can repeat.',
      },
      {
        topic: 'react-lists',
        prompt: 'A list uses the array index as its key, and a new item is added at the top. What can go wrong?',
        options: [
          'Nothing; indexes are always safe',
          'Typed input and other state can stay with the wrong item',
          'The list renders twice as many items',
          'React refuses to render',
        ],
        answer: 'B',
        explanation: 'Every item’s index changes, so React matches the old first item’s state to the new first item.',
      },
      {
        topic: 'js-basics',
        prompt: 'What does [1, 2, 3].map(n => n * 2) return?',
        options: ['[2, 4, 6]', '12', '[1, 2, 3]', 'undefined'],
        answer: 'A',
        explanation: 'map() calls the function on each item and returns a new array of the results; the original array is unchanged.',
      },
      {
        topic: 'js-basics',
        prompt: 'What is typeof null in JavaScript?',
        options: ['"null"', '"object"', '"undefined"', '"number"'],
        answer: 'B',
        explanation: 'It is a historical quirk of the language. Check for null with value === null.',
      },
      {
        topic: 'js-basics',
        prompt: 'What does 0.1 + 0.2 === 0.3 evaluate to?',
        options: ['true', 'false', 'It throws an error', 'undefined'],
        answer: 'B',
        explanation: 'Numbers are binary floating point, so 0.1 + 0.2 is 0.30000000000000004. Compare money in whole units, such as kobo.',
      },
      {
        topic: 'html-css',
        prompt: 'Which display value lays an element’s children out in a row by default?',
        options: ['display: block', 'display: flex', 'display: none', 'display: table-cell'],
        answer: 'B',
        explanation: 'A flex container’s default flex-direction is row. Use flex-direction: column to stack instead.',
      },
      {
        topic: 'html-css',
        prompt: 'A button shows only an icon. What does it need so a screen reader can announce what it does?',
        options: ['A title only', 'An aria-label', 'An alt attribute', 'tabindex="-1"'],
        answer: 'B',
        explanation: 'aria-label gives the button an accessible name. alt only works on images, and tabindex="-1" removes it from keyboard order.',
      },
      {
        topic: 'html-css',
        prompt: 'With box-sizing: border-box, a box has width: 200px, padding: 20px and a 2px border. How wide is it on screen?',
        options: ['200px', '240px', '244px', '222px'],
        answer: 'A',
        explanation: 'border-box puts padding and border inside the stated width. With content-box it would be 200 + 40 + 4 = 244px.',
      },
    ],
  },
  {
    id: 'risk',
    name: 'Credit Risk Analysis',
    shortName: 'Credit Risk',
    blurb: 'Scorecards, IFRS 9, monitoring',
    topics: [
      {
        id: 'expected-loss',
        name: 'Expected loss',
        notes:
          'Expected loss = PD × LGD × EAD: the chance of default, the share lost, and the amount owed at default. LGD = 1 − recovery rate.',
      },
      {
        id: 'scorecards',
        name: 'Scorecards',
        notes:
          'In a typical scorecard, a higher score means lower risk. Gini = 2 × AUC − 1. Weight of evidence for a bin is ln(share of goods ÷ share of bads).',
      },
      {
        id: 'ifrs9',
        name: 'IFRS 9 staging',
        notes:
          'Stage 1: no significant increase in credit risk, 12-month expected loss. Stage 2: significant increase (30+ days past due is the presumption), lifetime loss. Stage 3: credit-impaired, lifetime loss.',
      },
      {
        id: 'monitoring',
        name: 'Portfolio monitoring',
        notes:
          'Vintage analysis groups loans by the month they were granted. Roll rates show how many loans move into the next arrears bucket. A PSI above 0.25 signals a big shift in the scored population.',
      },
    ],
    questions: [
      {
        topic: 'expected-loss',
        prompt: 'A loan has PD 2%, LGD 40% and EAD ₦500,000. What is its expected loss?',
        options: ['₦4,000', '₦10,000', '₦200,000', '₦40,000'],
        answer: 'A',
        explanation: '0.02 × 0.40 × 500,000 = 4,000.',
      },
      {
        topic: 'expected-loss',
        prompt: 'What does an LGD of 40% mean?',
        options: [
          'A 40% chance the borrower defaults',
          '40% of the amount owed is lost if the borrower defaults',
          '40% of loans in the book default',
          '40% of the amount owed is recovered',
        ],
        answer: 'B',
        explanation: 'Loss given default is the share of the exposure lost once default happens. The chance of default is PD.',
      },
      {
        topic: 'expected-loss',
        prompt: 'Better collateral raises the recovery rate from 30% to 60%. How does LGD change?',
        options: ['From 30% to 60%', 'From 70% to 40%', 'From 70% to 30%', 'It does not change'],
        answer: 'B',
        explanation: 'LGD = 1 − recovery rate, so it falls from 70% to 40%.',
      },
      {
        topic: 'scorecards',
        prompt: 'In a typical application scorecard, what does a higher score mean?',
        options: ['Higher risk of default', 'Lower risk of default', 'A larger loan amount', 'Nothing on its own'],
        answer: 'B',
        explanation: 'Points are scaled so that good outcomes score higher; cut-offs approve applicants above a score.',
      },
      {
        topic: 'scorecards',
        prompt: 'A model has an AUC of 0.75. What is its Gini?',
        options: ['0.25', '0.5', '0.75', '1.5'],
        answer: 'B',
        explanation: 'Gini = 2 × AUC − 1 = 2 × 0.75 − 1 = 0.5.',
      },
      {
        topic: 'scorecards',
        prompt: 'The weight of evidence (WOE) of a bin is based on which ratio?',
        options: [
          'The bin’s share of goods divided by its share of bads, on a log scale',
          'The bin’s average loan size',
          'The number of applicants in the bin',
          'The bin’s PD × LGD',
        ],
        answer: 'A',
        explanation: 'WOE = ln(% of all goods in the bin ÷ % of all bads in the bin). Positive WOE means the bin is safer than average.',
      },
      {
        topic: 'ifrs9',
        prompt: 'A loan’s credit risk has not increased significantly since it was granted. Where does it sit under IFRS 9?',
        options: ['Stage 1, with a 12-month expected loss', 'Stage 2, with a lifetime expected loss', 'Stage 3', 'No allowance is needed'],
        answer: 'A',
        explanation: 'Performing loans without a significant increase in credit risk are Stage 1 and carry 12 months of expected loss.',
      },
      {
        topic: 'ifrs9',
        prompt: 'Under IFRS 9, being more than 30 days past due is a rebuttable presumption of what?',
        options: ['Default', 'A significant increase in credit risk (Stage 2)', 'Write-off', 'Cure'],
        answer: 'B',
        explanation: '30+ days past due presumes a significant increase in credit risk; 90+ days past due presumes default.',
      },
      {
        topic: 'ifrs9',
        prompt: 'What do Stage 2 and Stage 3 loans have in common?',
        options: ['A 12-month expected loss', 'A lifetime expected loss', 'No expected loss', 'A fixed 50% provision'],
        answer: 'B',
        explanation: 'Both stages carry lifetime expected credit loss. Stage 3 also recognises interest on the net amount.',
      },
      {
        topic: 'monitoring',
        prompt: 'What does a vintage analysis group loans by?',
        options: ['The month they were granted', 'The borrower’s age', 'The branch', 'The loan size'],
        answer: 'A',
        explanation: 'Grouping by origination month lets you compare how loans granted at different times perform at the same age.',
      },
      {
        topic: 'monitoring',
        prompt: 'What does a roll rate show?',
        options: [
          'The share of loans moving from one arrears bucket to the next',
          'The interest rate on new loans',
          'The number of new loans',
          'How long recoveries take',
        ],
        answer: 'A',
        explanation: 'For example, the share of loans 1–30 days past due this month that are 31–60 days past due next month.',
      },
      {
        topic: 'monitoring',
        prompt: 'A scorecard’s population stability index (PSI) is 0.3. What does that usually mean?',
        options: [
          'The scored population has shifted a lot and the model should be reviewed',
          'The model is getting more accurate',
          'Nothing; PSI is only for reporting',
          'Default rates have fallen',
        ],
        answer: 'A',
        explanation: 'A common rule of thumb: under 0.1 is stable, 0.1 to 0.25 is worth watching, above 0.25 is a significant shift.',
      },
    ],
  },
];

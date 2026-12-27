// The full text of the demo company's documents. Sample wording only: a real company puts its own text here.
const SAMPLE = '> Sample text for the demo company. HR replaces it with your own document.';

const POLICIES = {
  'Leave policy 2026': `${SAMPLE}

## 1. Who this is for
This policy covers everyone who works at the company, in every office and at home. Interns and people who join during the year get a share of the yearly days for the months that are left.

## 2. Your days in a year
- **Earned leave:** 18 days
- **Casual leave:** 8 days
- **Sick leave:** 10 days

Holidays and your weekly days off are never taken from these days. The Leave page always shows what you have left.

## 3. How to ask
1. Open **Leave** and choose **Apply for Leave**.
2. Pick the kind of leave and the dates. Atlas counts the working days for you.
3. Write a short reason and send it.

Your request goes to your manager. You get a notification when it is answered. Please wait for the answer before you book travel.

## 4. How early to ask
For planned leave of more than 5 working days, ask at least 14 days before it starts, so your team can plan. For casual leave, a day before is enough when you can manage it.

## 5. When you are sick
Tell your manager on the same day, before your shift starts if you can. If you are away for more than 2 days in a row, add a medical certificate when you are back. Nobody will ask you to work while you are on sick leave.

## 6. Other kinds of leave
Maternity, paternity and bereavement leave, and comp off for working on a day off, are agreed with HR when you need them. Talk to HR early. What you tell them stays private.

## 7. If you run out of days
You can ask for unpaid leave. Your salary for that month is lower by those days, and your payslip shows how many.

## 8. If your request is declined
Your manager has to write a reason. If you think it is unfair, talk to your manager first and then to HR.`,

  'Attendance and work from home': `${SAMPLE}

## 1. Working hours
The general shift is 09:30 to 18:30, India time, with a lunch break. There is a short grace period in the morning. After that the day is marked late.

## 2. Clocking in and out
Clock in on the **Attendance** page when you start and clock out when you finish. Choose where you are working: office, home or field. Please clock in only for yourself.

## 3. Forgot to clock in or out?
1. Open **Attendance**.
2. Choose **Fix a missed punch**.
3. Enter the right times and say what happened.

Your manager approves the correction. Send it within a few days, so your salary is right the first time.

## 4. Working from home
Agree your home days with your manager at the start of the week. Be reachable during your shift and join meetings on time. Some roles need to be in the office, and your manager will tell you if yours does.

## 5. Keeping work safe at home
- Lock your laptop when you leave it.
- Do not let family or friends use it.
- Do not print or keep other people's personal details at home.
- Tell IT straight away if your laptop is lost or stolen.

## 6. Extra hours
Ask your manager before you work extra hours, then add them under **Ask for overtime**. Hours that were not agreed before may not be paid.

## 7. Days off and holidays
A holiday or a weekly day off never counts as late or absent. If your manager asks you to work on one, talk to HR about comp off.

## 8. If this keeps going wrong
Being late often is first a conversation, not a punishment. If something at home or on the way to work makes it hard, tell your manager or HR and we will look for a way that works.`,

  'Expense policy': `${SAMPLE}

## 1. What you can claim
Money you spent for work: travel to a client, a hotel for a work trip, food on a work trip, courses you agreed with your manager, and small office things.

## 2. What you cannot claim
Your daily travel to the office, fines, personal shopping, and anything for friends or family.

## 3. Bills
Attach a bill for anything above ₹500. A clear photo is fine. The bill must show the date, the amount and what was bought.

## 4. How to claim
1. Open **Expenses** and choose **New claim**.
2. Pick the kind of expense, the date and the amount.
3. Attach the bill and send it.

Your manager checks it first and finance second. Claim within the same month when you can.

## 5. When you get the money
Approved claims are paid by finance. The Expenses page shows where each claim is.`,

  'Prevention of sexual harassment (POSH)': `${SAMPLE}

## 1. What this policy says
Everyone has the right to work without sexual harassment. It is never acceptable here, whoever does it and wherever it happens.

## 2. Who is protected
Everyone who works with us: employees, interns, people on contract, visitors and clients. It covers the office, work trips, client sites, work from home, calls, messages and company events.

## 3. What counts as harassment
- Touching someone who does not want it
- Asking for sexual favours
- Sexual jokes, comments, messages or pictures
- Staring, following or calling someone again and again
- Promising or threatening something at work in return for any of these

It does not matter if the person "did not mean it". What matters is that it was not wanted.

## 4. How to raise a complaint
1. Write down what happened, when, where and who saw it. Keep messages and pictures.
2. Send it to any member of the Internal Committee, or to HR, who will pass it on the same day.
3. If you cannot write it yourself, a committee member will help you.

Please do it as soon as you feel able to. The law sets a time limit, and the committee will explain it to you.

## 5. The Internal Committee
The committee has a senior woman as its head, members from the team, and one member from outside the company. HR keeps the names and phone numbers up to date and shares them with everyone.

## 6. What happens next
The committee hears both people separately and fairly. It can ask for changes while it is looking into it, such as a different reporting line or leave. It then writes its findings and tells the company what should be done.

## 7. It stays private
Only the people who need to know will know. Sharing names or details of a complaint is against this policy.

## 8. No payback
Nobody may punish you for complaining or for being a witness. If it happens, tell the committee. It is treated as seriously as the complaint itself.

## 9. What we ask of you
Read this policy, take the yearly training, and speak up when you see something wrong.`,

  'Group health insurance': `${SAMPLE}

## Who is covered
You, your husband or wife, your children and your parents share a cover of ₹5 lakh a year.

## In hospital
Show your health card at a network hospital and the insurer pays the hospital directly. For a planned stay, tell the insurer a few days before.

## At any other hospital
Pay first and keep every bill, report and prescription. HR will help you send the claim.

## Adding someone
Tell HR within 30 days when you get married or have a baby, so they are covered from the start.`,

  'Learning budget': `${SAMPLE}

## What you get
₹50,000 a year for courses, books and conferences that help you in your work.

## How to use it
1. Agree it with your manager first.
2. Pay for it and keep the bill.
3. Claim it from **Expenses** under Learning.

What you do not use does not move to the next year.`,

  'Internet and mobile': `${SAMPLE}

Claim up to ₹1,500 for broadband and ₹1,000 for mobile every month from **Expenses**. Attach the bill each month. The connection should be in your name or at the address you work from.`,
};

const confirmLine = '\n\n## What you confirm\nThat you have read this document and understood it. If something is wrong or not clear, do not confirm it yet. Ask HR from the **Requests** page.';
const PAPERS = {
  'Appointment letter': (p) => `${SAMPLE}

Dear ${p.name},

We are happy to have you with us as **${p.title || 'a member of the team'}**${p.joined ? ` from **${p.joined}**` : ''}.

## 1. Your work
Your manager will explain your work and your goals. They may change as the company grows, and we will talk to you first.

## 2. Your pay
Your salary is in your offer and on your payslips in Atlas. It is private, so please do not share it with others.

## 3. Hours and leave
Your hours follow the attendance policy and your days off follow the leave policy. Both are on the Documents page.

## 4. Trial period
Your first months are a trial period. Your manager will meet you during this time to talk about how it is going, and HR will tell you when it is over.

## 5. Private information
Keep company, client and employee information private, during your time here and after it.

## 6. What you make here
Work you create as part of your job belongs to the company.

## 7. If you leave
Either side gives notice in writing. The notice period is in your offer. Please return your laptop, card and papers on your last day.${confirmLine}`,
  POSH: () => `${POLICIES['Prevention of sexual harassment (POSH)']}${confirmLine}`,
  'Form 12BB': () => `${SAMPLE}

## What this form is
Form 12BB tells the company which tax savings you want counted, so the right tax is taken from your salary. It matters if you chose the old tax regime.

## What to keep ready
- **Rent:** rent receipts, and your landlord's PAN when the rent is high enough to need it
- **Travel:** tickets for leave travel, if you claim it
- **Home loan:** the interest certificate from your bank, and the lender's PAN
- **Savings:** proof of EPF, PPF, ELSS, life insurance or school fees
- **Health:** health insurance premium receipts

## What happens after you send it
Finance checks your proofs. If a proof is missing, that saving is not counted and more tax is taken in the last months of the year. You can still claim it when you file your own tax return.

## What you declare
That what you give to finance is true and complete, and that you will tell them if it changes.${confirmLine}`,
  NDA: () => `${SAMPLE}

## 1. What stays private
Client names and data, employee details, prices, code, plans, and anything marked private.

## 2. What you agree to
Use private information only for your work. Do not send it to your own email, personal drives or public tools. Ask first if you are not sure.

## 3. What you make at work
Code, designs, documents and ideas you create as part of your job belong to the company. Things you make in your own time, without company equipment or information, stay yours.

## 4. When you leave
Return or delete everything that belongs to the company. Your promise to keep information private continues after you leave.${confirmLine}`,
  Increment: (p) => `${SAMPLE}

Dear ${p.name},

Thank you for your work this year. Your salary has been revised for the new financial year. Your payslip in Atlas shows the new amounts from April.

If you have a question about it, talk to your manager or HR.`,
};

/** Fills in documents that have no text yet. Leaves alone anything HR has written, so it can run every time the demo starts. */
export async function fillDemoDocuments(db) {
  for (const [title, body] of Object.entries(POLICIES)) {
    await db.query('UPDATE public.company_documents SET body = $2 WHERE title = $1 AND body IS NULL AND file_id IS NULL', [title, body]);
  }
  const { rows } = await db.query(`SELECT d.id, d.title, p.name, p.title AS job, to_char(p.joined_date, 'FMDD Mon YYYY') AS joined
    FROM public.hr_documents d JOIN public.profiles p ON p.id = d.user_id WHERE d.body IS NULL AND d.file_id IS NULL`);
  for (const d of rows) {
    const key = Object.keys(PAPERS).find((k) => d.title.includes(k));
    if (key) await db.query('UPDATE public.hr_documents SET body = $2 WHERE id = $1', [d.id, PAPERS[key]({ name: d.name, title: d.job, joined: d.joined })]);
  }
}

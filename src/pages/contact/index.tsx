import Head from 'next/head';
import { useState, useRef, ChangeEvent, FormEvent } from 'react';
import styled from 'styled-components';
import {
  FaBuilding,
  FaEnvelope,
  FaLocationDot,
  FaMessage,
  FaPhone,
} from 'react-icons/fa6';
import { Colors, FontSizes, Radii, Spaces } from 'theme';
import {
  Button,
  FluidContainer,
  Input,
  PageMeta,
  Select,
  TextArea,
  Typography,
} from 'components';
import { Page } from 'modules';
import contacts from 'data/contacts.json';
import { categoryItems, CategoryOption } from 'types/CategoriesContact';
import { postJotformFeedback } from 'services';
import { useToast } from 'context/ToastContext';
import { ContactFormData } from 'types/Contact';
import { validateEmail } from 'lib/api';
import { useTurnstile } from 'hooks';

// TODO: replace '#' with Cal State LA's privacy policy URL (confirm the exact
// link with the campus privacy office) or a U-SU privacy page once one exists.
// const PRIVACY_POLICY_URL = '#';

const ContactGrid = styled(FluidContainer)`
  width: 100%;
  gap: ${Spaces.xl};

  @media (min-width: 900px) {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr);
    align-items: start; // vertical alignment of items
  }
`;

const Card = styled.div<{ color?: string; shadow?: boolean }>`
  background: ${(p) => p.color ?? 'white'};
  border-radius: 12px;
  padding: ${Spaces.xl};
  box-shadow: ${(p) => (p.shadow ? '0 2px 8px rgba(0,0,0,.1)' : 'none')};
`;

/* Sorted once here so the rendered order cannot drift from the data file's.
   Explicit locale: this runs on server and client, and a collation
   difference between them would be a hydration mismatch. */
const SORTED_CONTACTS = [...contacts].sort((a, b) =>
  a.office.localeCompare(b.office, 'en'),
);

const CardHeading = styled.div`
  display: flex;
  align-items: center;
  gap: ${Spaces.sm};
  margin-bottom: ${Spaces.lg};
`;

/* Black glyph on the primary yellow: the one pairing the brand allows on
   that fill, and it clears contrast comfortably. */
const IconBadge = styled.span<{ $size: string }>`
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: ${(p) => p.$size};
  height: ${(p) => p.$size};
  border-radius: ${Radii.circle};
  background: ${Colors.primary};
  color: ${Colors.black};
`;

const Address = styled.address`
  display: flex;
  align-items: flex-start;
  gap: ${Spaces.md};
  font-style: normal;
`;

const DepartmentList = styled.ul`
  list-style: none;
  margin: 0;
  padding: 0;
`;

const DepartmentRow = styled.li`
  padding: ${Spaces.md} 0;
  border-top: 1px solid ${Colors.greyLighter};

  &:last-child {
    padding-bottom: 0;
  }
`;

/* Underlined at rest so the addresses read as links before a pointer finds
   them; on hover the pill fills rather than recoloring, per the site's hover
   rule. The negative margin cancels the padding so text stays aligned with the
   department name above it. */
const ContactLink = styled.a`
  display: inline-flex;
  align-items: center;
  gap: ${Spaces.sm};
  margin: 0 -${Spaces.sm};
  padding: ${Spaces.xs} ${Spaces.sm};
  border-radius: ${Radii.control};
  color: ${Colors.black};
  text-decoration: underline;
  text-underline-offset: 3px;
  overflow-wrap: anywhere;
  transition: background-color 0.15s ease, color 0.15s ease;

  svg {
    flex-shrink: 0;
    color: ${Colors.greyMid};
    transition: color 0.15s ease;
  }

  &:hover,
  &:focus-visible {
    background-color: ${Colors.primary};
    color: ${Colors.black};
  }

  &:hover svg,
  &:focus-visible svg {
    color: ${Colors.black};
  }
`;

const FormGroup = styled.div`
  margin-bottom: ${Spaces.lg};
`;

const FormRow = styled.div`
  display: grid;
  grid-template-columns: 2fr 1fr;
  gap: ${Spaces.md};
  margin-bottom: ${Spaces.lg};

  @media (max-width: 580px) {
    grid-template-columns: 1fr;
  }
`;

const ErrorText = styled.span`
  color: #dc2626;
  font-size: 14px;
  margin-top: ${Spaces.xs};
  display: block;
`;

const Label = styled.label`
  display: block;
  margin-bottom: ${Spaces.xs};
  font-weight: 400;
  font-size: ${FontSizes.xs};
`;

const RequiredMark = styled.span`
  color: #dc2626; /* or Colors.red if in your theme */
`;

const StyledTextArea = styled(TextArea)`
  border: 2px solid black;
  border-radius: 4px;
`;

/* Zero-height for nearly every visitor. Turnstile only draws a visible widget
   here when Cloudflare needs an interaction, and only then needs room before
   the submit button. */
const TurnstileSlot = styled.div<{ $isInteractive: boolean }>`
  margin-bottom: ${(p) => (p.$isInteractive ? Spaces.lg : '0')};
`;

const HoneypotField = styled.div`
  position: absolute;
  left: -9999px;
  opacity: 0;
  height: 0;
  width: 0;
  overflow: hidden;
`;

interface FormErrors {
  subject?: string;
  category?: string;
  email?: string;
  message?: string;
  firstName?: string;
}

export default function Contact() {
  const [formData, setFormData] = useState<ContactFormData>({
    subject: '',
    category: '' as CategoryOption,
    email: '',
    message: '',
    firstName: '',
    lastInitial: '',
  });
  const { showToast } = useToast();

  const [errors, setErrors] = useState<FormErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [honeypot, setHoneypot] = useState('');

  /* Stamped once on first render so the submit can report how long the form was
     open. A script that POSTs the moment the page loads cannot produce a
     plausible duration; see `isTooFastToBeHuman` in the API route. A ref rather
     than state because reading it must never trigger a re-render. */
  const formMountedAt = useRef(Date.now());

  const turnstile = useTurnstile(
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY,
    'contact',
  );

  const validateForm = (): boolean => {
    const newErrors: FormErrors = {};

    const emailError = validateEmail(formData.email);
    if (emailError) newErrors.email = emailError;
    if (!formData.subject.trim()) {
      newErrors.subject = 'Subject is required';
    }

    if (!formData.category) {
      newErrors.category = 'Category is required';
    }

    if (!formData.message.trim()) {
      newErrors.message = 'Message is required';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleInputChange = (
    e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => {
    const { name, value } = e.target;

    const filteredValue =
      name === 'lastInitial' ? value.replace(/[^A-Za-z]/g, '') : value;

    setFormData((prev) => ({ ...prev, [name]: filteredValue }));
    // Clear error when user starts typing
    if (errors[name as keyof FormErrors]) {
      setErrors((prev) => ({ ...prev, [name]: undefined }));
    }
  };

  const handleCategoryChange = (value: string) => {
    setFormData((prev) => ({ ...prev, category: value as CategoryOption }));
    if (errors.category) {
      setErrors((prev) => ({ ...prev, category: undefined }));
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    if (!validateForm()) {
      return;
    }

    setIsSubmitting(true);

    let turnstileToken: string | null;
    try {
      turnstileToken = await turnstile.getToken();
    } catch (error: unknown) {
      /* Blocked by a privacy extension, offline, or a failed challenge. The
         phone numbers beside the form are the fallback. */
      showToast('Verification failed. Please try again.', 'error');
      console.error(error);
      turnstile.reset();
      setIsSubmitting(false);
      return;
    }

    try {
      await postJotformFeedback({
        ...formData,
        website: honeypot,
        formFillDurationMs: Date.now() - formMountedAt.current,
        turnstileToken: turnstileToken ?? undefined,
      });

      showToast('Your response has been successfully sent!', 'success');

      setFormData({
        firstName: '',
        lastInitial: '',
        email: '',
        subject: '',
        category: '',
        message: '',
      });

      setHoneypot('');
      /* Restart the clock so a follow-up submission is timed from here rather
         than from page load, which would otherwise let every message after the
         first skip the too-fast check entirely. */
      formMountedAt.current = Date.now();
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : '';

      showToast(
        message.includes('Too many') || message.includes('maximum')
          ? 'You have reached the maximum number of submission attempts at this time. Please try again later.'
          : message.includes('Verification')
          ? 'Verification failed. Please try again.'
          : 'Error: Your response has not been successfully sent.',
        'error',
      );

      console.error(error);
    } finally {
      /* Tokens are single-use, so every attempt needs a fresh one. */
      turnstile.reset();
      setIsSubmitting(false);
    }
  };

  return (
    <Page>
      <PageMeta
        title="Contact the U–SU"
        description="The University-Student Union inc.(U-SU) at California State University, Los Angeles was established in 1975 and provides a unique setting for the encouragement of broad social, cultural, recreational, and informal educational programming for the university and its surroundings."
        path="/contact"
        socialTitle="Contact the Cal State LA U-SU"
        socialDescription="Questions, feedback, or a report to file? Reach the University-Student Union team, or find the right department directly."
      />
      <Head>
        <meta
          name="keywords"
          content="The University Student Union, California State University Los Angeles, Student Union, CSULA, Cal State LA, U-SU, USU, Student, Organizations, Cross Cultural Centers, Center For Student Involvement, Fitness Center, Student Organizations, Calendar, Events, Gender and Sexuality Resource Center, Pan African Resource Center, Asian Pacific Islander, Chicana Latina, Information and Event Services, Distinguished Women Awards, Cultural Graduate Celebrations, Employment Opportunities, Board of Directors, Jobs, complaints, feedback, contact, connect, report, issue, question"
          key="keywords"
        />
      </Head>

      <FluidContainer backgroundImage="https://bubqscxokeycpuuoqphp.supabase.co/storage/v1/object/public/pages/backgrounds/subtle-background-2.webp">
        <Typography
          variant="titleLarge"
          weight="700"
          as="h1"
          margin={`0 0 ${Spaces.md}`}
        >
          Contact Us
        </Typography>
        <Typography as="p">
          Share feedback, report an issue, or ask a question.
        </Typography>
      </FluidContainer>
      <FluidContainer
        flex
        justifyContent="flex-start"
        flexWrap="wrap"
        flexDirection="row"
        backgroundColor="greyLightest"
      >
        <ContactGrid as="div">
          <Card as="aside" shadow>
            <CardHeading>
              <IconBadge $size="40px">
                <FaBuilding size={18} aria-hidden />
              </IconBadge>
              <Typography weight="700" as="h2" margin="0">
                University&ndash;Student Union
              </Typography>
            </CardHeading>
            <Address>
              <IconBadge $size="32px">
                <FaLocationDot size={14} aria-hidden />
              </IconBadge>
              <div>
                <Typography as="p">5154 State University Dr</Typography>
                <Typography as="p">Los Angeles, CA 90032</Typography>
              </div>
            </Address>

            <Typography
              weight="700"
              as="h3"
              margin={`${Spaces.xl} 0 ${Spaces.sm}`}
            >
              Departments
            </Typography>
            <DepartmentList>
              {SORTED_CONTACTS.map((c) => (
                <DepartmentRow key={c.office}>
                  <Typography weight="700" margin={`0 0 ${Spaces.xs}`}>
                    {c.office}
                  </Typography>
                  {c.tel.map((t) => (
                    <Typography as="p" key={t}>
                      <ContactLink href={`tel:${t.replace(/\D/g, '')}`}>
                        <FaPhone size={12} aria-hidden />
                        {t}
                      </ContactLink>
                    </Typography>
                  ))}
                  {c.email && (
                    <Typography as="p">
                      <ContactLink href={`mailto:${c.email}`}>
                        <FaEnvelope size={12} aria-hidden />
                        {c.email}
                      </ContactLink>
                    </Typography>
                  )}
                </DepartmentRow>
              ))}
            </DepartmentList>
          </Card>

          <Card as="section" shadow>
            <CardHeading>
              <IconBadge $size="40px">
                <FaMessage size={16} aria-hidden />
              </IconBadge>
              <Typography weight="700" as="h2" margin="0">
                Give Us Your Feedback
              </Typography>
            </CardHeading>

            {/* Turnstile loads on the form's first focus, not with the page,
                so a visitor who only reads the page never contacts
                Cloudflare. */}
            <form
              onSubmit={handleSubmit}
              onFocus={turnstile.prepare}
              noValidate
            >
              <FormGroup>
                <Label htmlFor="subject">
                  Subject <RequiredMark aria-label="required">*</RequiredMark>
                </Label>
                <Input
                  id="subject"
                  name="subject"
                  type="text"
                  value={formData.subject}
                  maxLength={60}
                  onChange={handleInputChange}
                  aria-invalid={!!errors.subject}
                  aria-describedby={
                    errors.subject ? 'subject-error' : undefined
                  }
                  required
                />
                {errors.subject && (
                  <ErrorText id="subject-error" role="alert">
                    {errors.subject}
                  </ErrorText>
                )}
              </FormGroup>

              <FormGroup>
                <Label htmlFor="category">
                  Category <RequiredMark aria-label="required">*</RequiredMark>
                </Label>
                <Select
                  id="category"
                  value={formData.category || undefined}
                  onValueChange={handleCategoryChange}
                  items={categoryItems}
                  placeholder="Select..."
                  required
                />
                {errors.category && (
                  <ErrorText id="category-error" role="alert">
                    {errors.category}
                  </ErrorText>
                )}
              </FormGroup>

              <FormGroup>
                <Label htmlFor="email">
                  Email <RequiredMark aria-label="required">*</RequiredMark>
                </Label>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  value={formData.email}
                  maxLength={254}
                  onChange={handleInputChange}
                  aria-invalid={!!errors.email}
                  aria-describedby={errors.email ? 'email-error' : undefined}
                  required
                />
                {errors.email && (
                  <ErrorText id="email-error" role="alert">
                    {errors.email}
                  </ErrorText>
                )}
              </FormGroup>

              <FormGroup>
                <Label htmlFor="message">
                  Message <RequiredMark aria-label="required">*</RequiredMark>
                </Label>
                <StyledTextArea
                  id="message"
                  name="message"
                  rows={6}
                  maxLength={1000}
                  value={formData.message}
                  onChange={(
                    e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
                  ) => handleInputChange(e)}
                  aria-invalid={!!errors.message}
                  aria-describedby={
                    errors.message
                      ? 'message-error message-count'
                      : 'message-count'
                  }
                  required
                />
                {errors.message && (
                  <ErrorText id="message-error" role="alert">
                    {errors.message}
                  </ErrorText>
                )}
                <Typography id="message-count" aria-live="polite">
                  {formData.message.length} / 1000
                </Typography>
              </FormGroup>

              <FormRow>
                <FormGroup>
                  <Label htmlFor="firstName">First Name</Label>
                  <Input
                    id="firstName"
                    name="firstName"
                    type="text"
                    value={formData.firstName}
                    maxLength={50}
                    onChange={handleInputChange}
                  />
                </FormGroup>

                <FormGroup>
                  <Label htmlFor="lastInitial">Last Initial</Label>
                  <Input
                    id="lastInitial"
                    name="lastInitial"
                    type="text"
                    maxLength={1}
                    pattern="[A-Za-z]"
                    value={formData.lastInitial}
                    onChange={handleInputChange}
                  />
                </FormGroup>
              </FormRow>

              <HoneypotField aria-hidden="true">
                <label htmlFor="website">Website</label>
                <input
                  id="website"
                  name="website"
                  type="text"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                  tabIndex={-1}
                  autoComplete="off"
                />
              </HoneypotField>

              <FluidContainer padding="0" margin={`0 0 ${Spaces['xl']} 0`}>
                <Typography variant="span" size="xs" margin="0">
                  We use the information you submit only to review your
                  feedback, respond if needed or when possible, and to improve
                  our facilities and services. We do not sell your information,
                  and we only share it with the service providers that help us
                  operate this form.
                  {/* See our{' '}
                  <a href={PRIVACY_POLICY_URL}>Privacy Policy</a> for details. */}
                </Typography>
              </FluidContainer>
              <TurnstileSlot
                ref={turnstile.containerRef}
                $isInteractive={turnstile.isInteractive}
              />
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? 'Sending...' : 'Submit'}
              </Button>
            </form>
          </Card>
        </ContactGrid>
      </FluidContainer>
    </Page>
  );
}

import Head from 'next/head';
import { useState } from 'react';
import styled from 'styled-components';
import { Button, Card, FluidContainer, Image, Typography } from 'components';
import items from 'data/backoffice.json';
import graffixData from 'data/graffixRequest.json';
import { useBreakpoint } from 'hooks';
import {
  GenericModal,
  GraffixGuidelines,
  Page,
  UtilityHeroHeader,
} from 'modules';
import { Colors, media, Spaces } from 'theme';

interface PackageSection {
  label: string;
  items: string[];
}

interface RequestPackage {
  title: string;
  subtitle: string;
  iconSrc: string;
  iconAlt: string;
  sections: PackageSection[];
}

const RequestContainer = styled.button`
  ${media('tablet')(`min-width: 100%;`)}
  min-width: calc(33.33% - 8px);
  flex: 1;
  margin: ${Spaces.lg} 0;
  cursor: pointer;
  border-radius: 4px;
  background: none;
  border: none;
  padding: 0;
  text-align: left;
  &:focus-visible {
    outline: 3px solid ${Colors.primary};
    outline-offset: 4px;
  }
`;

const requestPackages = graffixData.packages as RequestPackage[];

function PackageContent({ sections }: { sections: PackageSection[] }) {
  return (
    <FluidContainer
      flex
      flexDirection="column"
      justifyContent="center"
      innerMaxWidth="100%"
    >
      {sections.map((section) => (
        <div key={section.label}>
          <Typography variant="label" as="h3" margin={`${Spaces.sm} 0`}>
            {section.label}
          </Typography>
          {section.items.map((item) => (
            <Typography as="p" key={item}>
              {item}
            </Typography>
          ))}
        </div>
      ))}
    </FluidContainer>
  );
}

export default function Backoffice() {
  const { isMobile } = useBreakpoint();
  const [modalIsOpen, setIsOpen] = useState(false);
  const [modalData, setModalData] = useState<RequestPackage | null>(null);

  return (
    <Page>
      <Head>
        <title>Graffix Backoffice</title>
        <meta name="robots" content="noindex,nofollow" />
      </Head>
      <UtilityHeroHeader
        src="https://bubqscxokeycpuuoqphp.supabase.co/storage/v1/object/public/pages/backgrounds/subtle-background-4.webp"
        alt=""
        title="Graffix Backoffice"
        eyebrow="Spring 2027"
        description="Requests for Graphics"
        height="60vh"
        minHeight="340px"
      >
        <Button href="https://form.jotform.com/231835701552150">
          Request Form
        </Button>
      </UtilityHeroHeader>
      <FluidContainer>
        <Typography as="h2" variant="title" size={isMobile ? 'lg' : '2xl'}>
          Marketing Packages
        </Typography>
      </FluidContainer>
      <FluidContainer
        flex
        flexWrap="wrap"
        justifyContent="space-between"
        padding="0px 32px"
      >
        {requestPackages.map((props) => (
          <RequestContainer
            key={props.title}
            type="button"
            onClick={() => {
              setModalData(props);
              setIsOpen(true);
            }}
          >
            <Card
              topBorder
              iconAlt={`${props.iconAlt}`}
              iconSrc={`${props.iconSrc}`}
              key={`${props.title}`}
              margin={`${Spaces.md}`}
              minHeight="100%"
              title={`${props.title}`}
            />
          </RequestContainer>
        ))}
      </FluidContainer>
      <GraffixGuidelines />
      <FluidContainer>
        <Typography as="h2" variant="title" size={isMobile ? 'lg' : '2xl'}>
          Item Selection Examples:
        </Typography>
        <FluidContainer
          flex
          flexWrap="wrap"
          padding="0px"
          justifyContent="space-between"
        >
          {items.map((item) => (
            <Card
              width={isMobile ? '100%' : '45%'}
              key={item.title}
              margin={`${Spaces.md} 0px`}
            >
              <Image src={item.src} alt={item.alt} width="100%" />
              <Typography as="p">{item.title}</Typography>
            </Card>
          ))}
        </FluidContainer>
      </FluidContainer>
      {modalData && (
        <GenericModal
          isOpen={modalIsOpen}
          onRequestClose={() => setIsOpen(false)}
        >
          <Typography variant="titleSmall" as="h2" margin="16px 0">
            {modalData.title}
          </Typography>
          <br />
          <PackageContent sections={modalData.sections} />
        </GenericModal>
      )}
    </Page>
  );
}

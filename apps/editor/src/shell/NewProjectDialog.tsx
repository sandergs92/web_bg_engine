import { useMemo } from "react";
import { Button, Modal, SimpleGrid, Stack, Text } from "@mantine/core";

import { samples } from "../samples/index.js";
import { templates } from "../templates/index.js";
import { TemplateDrawing } from "./TemplateDrawing.js";
import styles from "./NewProjectDialog.module.css";

export interface NewProjectDialogProps {
  opened: boolean;
  onClose: () => void;
  onTemplate: (id: string) => void;
  onSample: (id: string) => void;
}

export function NewProjectDialog({ opened, onClose, onTemplate, onSample }: NewProjectDialogProps) {
  const choices = useMemo(
    () => templates.map((template) => ({ ...template, project: template.load() })),
    [],
  );
  const sampleChoices = useMemo(
    () => samples.map((sample) => ({ ...sample, project: sample.load() })),
    [],
  );
  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={<Text fw={700}>New project</Text>}
      centered
      size="xl"
    >
      <Stack gap="md">
        <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="md">
          {choices.map((template) => (
            <Button
              key={template.id}
              className={styles.template}
              variant="default"
              aria-label={template.name}
              onClick={() => onTemplate(template.id)}
            >
              <Stack className={styles.templateContent} gap={4} align="center">
                <TemplateDrawing project={template.project} />
                <Text fw={600}>{template.name}</Text>
                <Text size="sm" ta="center" c="dimmed">
                  {template.description}
                </Text>
              </Stack>
            </Button>
          ))}
        </SimpleGrid>
        <Text fw={600}>Samples</Text>
        <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="md">
          {sampleChoices.map((sample) => (
            <Button
              key={sample.id}
              className={styles.template}
              variant="default"
              aria-label={sample.name}
              onClick={() => onSample(sample.id)}
            >
              <Stack className={styles.templateContent} gap={4} align="center">
                <TemplateDrawing project={sample.project} kind="sample" />
                <Text fw={600}>{sample.name}</Text>
                <Text size="sm" ta="center" c="dimmed">
                  {sample.project.description}
                </Text>
              </Stack>
            </Button>
          ))}
        </SimpleGrid>
      </Stack>
    </Modal>
  );
}

export default NewProjectDialog;

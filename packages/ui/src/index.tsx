import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Theme } from "@astryxdesign/core/theme";
import { VStack } from "@astryxdesign/core/VStack";
import { neutralTheme } from "@astryxdesign/theme-neutral/built";

export type StatusViewProps = {
  name: string;
  statusTitle: string;
  statusDetail: string;
};

/** A whole page that names the product and says its state in words. */
export function StatusView({
  name,
  statusTitle,
  statusDetail,
}: StatusViewProps) {
  return (
    <Theme theme={neutralTheme} mode="system">
      <main>
        <VStack gap={3} padding={4}>
          <Heading level={1}>{name}</Heading>
          <Card>
            <VStack gap={2}>
              <Heading level={2}>{statusTitle}</Heading>
              <Text type="body">{statusDetail}</Text>
            </VStack>
          </Card>
        </VStack>
      </main>
    </Theme>
  );
}

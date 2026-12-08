const localitySeparator = ', '

export function stopDisplayName(name: string): string {
  const separatorAt = name.indexOf(localitySeparator)
  return separatorAt === -1 ? name : name.slice(separatorAt + localitySeparator.length)
}

export function stopLocality(name: string): string | undefined {
  const separatorAt = name.indexOf(localitySeparator)
  return separatorAt === -1 ? undefined : name.slice(0, separatorAt)
}
